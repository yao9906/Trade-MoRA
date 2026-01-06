const API_URL = 'http://127.0.0.1:5000';
let currentTasks = [];

async function uploadFile() {
    const fileInput = document.getElementById('fileInput');
    const file = fileInput.files[0];
    if (!file) return alert('Please select a file');

    const formData = new FormData();
    formData.append('file', file);

    try {
        const response = await fetch(`${API_URL}/upload`, {
            method: 'POST',
            body: formData
        });
        const result = await response.json();
        
        if (response.ok) {
            alert('Upload successful!');
            displaySummary(result.summary);
        } else {
            alert('Upload failed: ' + result.error);
        }
    } catch (error) {
        console.error('Error:', error);
        alert('Upload failed');
    }
}

function displaySummary(summary) {
    const container = document.getElementById('data-summary');
    container.innerHTML = `
        <p><strong>Rows:</strong> ${summary.row_count}</p>
        <p><strong>Columns:</strong> ${summary.columns.join(', ')}</p>
        <p><strong>Years:</strong> ${summary.years.join(', ')}</p>
    `;
}

function addMessage(role, text) {
    const chatHistory = document.getElementById('chat-history');
    const div = document.createElement('div');
    div.className = `message ${role}`;
    div.textContent = text;
    chatHistory.appendChild(div);
    chatHistory.scrollTop = chatHistory.scrollHeight;
}

async function submitGoal() {
    const input = document.getElementById('goalInput');
    const goal = input.value;
    if (!goal) return;

    addMessage('user', goal);
    input.value = '';
    addMessage('agent', 'Thinking... generating analysis tasks...');

    try {
        const response = await fetch(`${API_URL}/recommend_tasks`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ goal })
        });
        const tasks = await response.json();
        
        if (tasks.error) {
            addMessage('agent', `Error: ${tasks.error}`);
        } else {
            currentTasks = tasks.map((t, i) => ({ ...t, id: i, status: 'pending' }));
            renderTasks();
            addMessage('agent', `I've identified ${tasks.length} tasks. Click on a task to execute it.`);
        }
    } catch (error) {
        console.error('Error:', error);
        addMessage('agent', 'Error generating tasks');
    }
}

function renderTasks() {
    const container = document.getElementById('task-list');
    container.innerHTML = '';
    
    currentTasks.forEach(task => {
        const div = document.createElement('div');
        const isSubtask = task.parentId !== undefined;
        div.className = `task-item ${task.status === 'executing' ? 'active' : ''}`;
        if (isSubtask) {
            div.style.marginLeft = '20px';
            div.style.borderLeft = '3px solid #2196f3';
        }
        
        let scoreHtml = '';
        if (task.score) {
            scoreHtml = `<span style="font-size:10px; color:#666; margin-right:5px;">Score: ${task.score}/10</span>`;
        }

        div.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center;">
                <h4>${task.label}</h4>
                <div>
                    ${scoreHtml}
                    <span class="task-status status-${task.status}">${task.status}</span>
                </div>
            </div>
            <p>${task.description}</p>
            ${task.explanation ? `<p style="font-size:11px; color:#888; margin-top:4px; font-style:italic;">${task.explanation}</p>` : ''}
        `;
        div.onclick = () => runTask(task);
        container.appendChild(div);
    });
}

async function runTask(task) {
    // 1. If completed, just show result
    if (task.status === 'completed') {
        if (task.result) {
             document.getElementById('viz-title').textContent = task.label;
             document.getElementById('viz-insight').textContent = task.result.insight || '';
             renderVisualization(task.result.data, task.result.visualization_type);
             addMessage('agent', `Showing cached result for: ${task.label}`);
        }
        return;
    }

    if (task.status === 'executing') return;
    
    // 2. Execute
    task.status = 'executing';
    renderTasks();
    
    document.getElementById('viz-container').innerHTML = '';
    document.getElementById('viz-title').textContent = task.label;
    document.getElementById('viz-insight').textContent = '';

    // Show progress UI
    const progressContainer = document.getElementById('progress-container');
    const progressBar = document.getElementById('progress-bar');
    const progressText = document.getElementById('progress-text');
    
    progressContainer.style.display = 'block';
    progressText.style.display = 'block';
    progressBar.style.width = '0%';
    progressText.textContent = 'Starting task...';

    try {
        // Step A: Execute with Streaming
        const response = await fetch(`${API_URL}/execute_task`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ task })
        });

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let execResult = null;

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n\n');
            buffer = lines.pop(); 
            
            for (const line of lines) {
                if (line.startsWith('data: ')) {
                    const jsonStr = line.slice(6);
                    try {
                        const data = JSON.parse(jsonStr);
                        
                        if (data.error) {
                            throw new Error(data.error);
                        }
                        
                        if (data.progress) {
                            progressBar.style.width = `${data.progress}%`;
                            progressText.textContent = data.message;
                        }
                        
                        if (data.result) {
                            execResult = data.result;
                        }
                    } catch (e) {
                        console.error('Error parsing SSE data:', e);
                    }
                }
            }
        }

        if (!execResult) {
            throw new Error("No result received from server");
        }

        // Store result
        task.result = execResult;
        
        // Render Viz
        document.getElementById('viz-insight').textContent = execResult.insight || '';
        renderVisualization(execResult.data, execResult.visualization_type);

        // Hide progress
        setTimeout(() => {
            progressContainer.style.display = 'none';
            progressText.style.display = 'none';
        }, 500);

        // Step B: Decompose / Evaluate
        addMessage('agent', `Evaluating task "${task.label}"...`);
        
        const taskForEval = { label: task.label, description: task.description };
        
        const decompResponse = await fetch(`${API_URL}/decompose_task`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
                task: taskForEval, 
                result_summary: execResult.insight 
            })
        });
        const decompResult = await decompResponse.json();

        // Robust check for decomposition result
        const score = (decompResult && decompResult.score) ? decompResult.score : 0;
        const explanation = (decompResult && decompResult.explanation) ? decompResult.explanation : "Completed.";
        const subtasks = (decompResult && Array.isArray(decompResult.subtasks)) ? decompResult.subtasks : [];

        task.score = score;
        task.explanation = explanation;
        task.status = 'completed';

        addMessage('agent', `Task completed. Score: ${task.score}/10. ${task.explanation}`);

        // Step C: Add subtasks if any
        if (subtasks.length > 0) {
            addMessage('agent', `Adding ${subtasks.length} subtasks based on evaluation.`);
            
            const newTasks = subtasks.map((t, i) => ({
                ...t,
                id: `${task.id}-${i}`,
                status: 'pending',
                parentId: task.id
            }));
            
            const idx = currentTasks.findIndex(t => t.id === task.id);
            if (idx !== -1) {
                currentTasks.splice(idx + 1, 0, ...newTasks);
            } else {
                currentTasks.push(...newTasks);
            }
        }

    } catch (error) {
        console.error('Error:', error);
        task.status = 'failed';
        document.getElementById('viz-container').innerHTML = `<p style="color:red">Error: ${error.message || 'System Error'}</p>`;
        addMessage('agent', `Task failed: ${error.message}`);
        progressContainer.style.display = 'none';
        progressText.style.display = 'none';
    }
    renderTasks();
}
