function renderVisualization(data, type) {
    const container = document.getElementById('viz-container');
    container.innerHTML = ''; // Clear previous

    if (!data || data.length === 0) {
        container.innerHTML = '<p>No data available to visualize.</p>';
        return;
    }

    const width = container.clientWidth;
    const height = container.clientHeight;
    const margin = {top: 20, right: 20, bottom: 30, left: 40};

    const svg = d3.select("#viz-container").append("svg")
        .attr("width", width)
        .attr("height", height);

    try {
        // Simple generic renderers based on type
        // Note: This is a simplified implementation. A real system would need more robust mapping.
        
        if (type.toLowerCase().includes('bar')) {
            renderBarChart(svg, data, width, height, margin);
        } else if (type.toLowerCase().includes('line')) {
            renderLineChart(svg, data, width, height, margin);
        } else if (type.toLowerCase().includes('scatter')) {
            renderScatterChart(svg, data, width, height, margin);
        } else if (type.toLowerCase().includes('network') || type.toLowerCase().includes('graph')) {
            renderNetwork(svg, data, width, height, margin);
        } else {
            container.innerHTML = `<p>Visualization type '${type}' not fully implemented in this demo. Data records: ${data.length}</p>`;
            console.log(data);
        }
    } catch (e) {
        console.error("Visualization Error:", e);
        container.innerHTML += `<p style="color:red">Error rendering chart: ${e.message}</p>`;
    }
}

function renderBarChart(svg, data, width, height, margin) {
    if (!data || data.length === 0) return;

    // Helper to detect type from first non-null value
    const getType = (key) => {
        const validRow = data.find(d => d[key] !== null && d[key] !== undefined);
        return validRow ? typeof validRow[key] : 'undefined';
    };

    const keys = Object.keys(data[0]);
    
    // Find X (prefer string)
    let xKey = keys.find(k => getType(k) === 'string');
    
    // Find Y (prefer number)
    let yKey = keys.find(k => getType(k) === 'number');

    // Fallbacks
    if (!xKey && keys.length > 0) xKey = keys[0];
    if (!yKey && keys.length > 1) yKey = keys[1];
    
    // If still no Y and X is numeric, maybe X is actually Y?
    if (!yKey && xKey && getType(xKey) === 'number') {
        yKey = xKey;
        xKey = null; // We need a new X
    }

    // If we have Y but no X, use index
    if (yKey && !xKey) {
        data = data.map((d, i) => ({ ...d, _index: i.toString() }));
        xKey = '_index';
    }

    if (!xKey || !yKey) {
        throw new Error("Could not identify X and Y axes from data columns: " + keys.join(", "));
    }

    const x = d3.scaleBand()
        .domain(data.map(d => d[xKey]))
        .range([margin.left, width - margin.right])
        .padding(0.1);

    const y = d3.scaleLinear()
        .domain([0, d3.max(data, d => d[yKey])]).nice()
        .range([height - margin.bottom, margin.top]);

    svg.append("g")
        .attr("fill", "steelblue")
        .selectAll("rect")
        .data(data)
        .join("rect")
        .attr("x", d => x(d[xKey]))
        .attr("y", d => y(d[yKey]))
        .attr("height", d => y(0) - y(d[yKey]))
        .attr("width", x.bandwidth())
        .append("title")
        .text(d => `${d[xKey]}: ${d[yKey]}`);

    svg.append("g")
        .attr("transform", `translate(0,${height - margin.bottom})`)
        .call(d3.axisBottom(x).tickFormat(d => d.length > 10 ? d.substring(0,10)+'...' : d))
        .selectAll("text")
        .style("text-anchor", "end")
        .attr("dx", "-.8em")
        .attr("dy", ".15em")
        .attr("transform", "rotate(-45)");

    svg.append("g")
        .attr("transform", `translate(${margin.left},0)`)
        .call(d3.axisLeft(y));
}

function renderNetwork(svg, data, width, height, margin) {
    if (!data || data.length === 0) return;
    
    // Try to find source/target columns case-insensitively
    const keys = Object.keys(data[0]);
    
    // Helper to find key by partial match or exact match in list
    const findKey = (candidates) => {
        for (const cand of candidates) {
            const found = keys.find(k => k.toLowerCase() === cand.toLowerCase() || k.toLowerCase().includes(cand.toLowerCase()));
            if (found) return found;
        }
        return null;
    };

    let sourceKey = findKey(['source', 'src', 'reporter', 'exporter', 'from', 'origin']);
    let targetKey = findKey(['target', 'dst', 'partner', 'importer', 'to', 'destination']);
    const valueKey = findKey(['value', 'weight', 'count', 'amount', 'volume']) || 'Value';

    // Fallback: if we have exactly 2 string columns, assume they are source/target
    if (!sourceKey || !targetKey) {
        const stringKeys = keys.filter(k => typeof data[0][k] === 'string');
        if (stringKeys.length >= 2) {
            sourceKey = stringKeys[0];
            targetKey = stringKeys[1];
        }
    }

    // Expects Source, Target in data
    const links = data.map(d => ({
        source: d[sourceKey], 
        target: d[targetKey], 
        value: d[valueKey] || 1
    })).filter(l => l.source && l.target); // Filter invalid links

    if (links.length === 0) {
        throw new Error(`No valid links found. Expected columns like Source/Target. Found: ${keys.join(', ')}`);
    }

    const nodes = Array.from(new Set(links.flatMap(l => [l.source, l.target]))).map(id => ({id}));

    const simulation = d3.forceSimulation(nodes)
        .force("link", d3.forceLink(links).id(d => d.id))
        .force("charge", d3.forceManyBody().strength(-400))
        .force("center", d3.forceCenter(width / 2, height / 2));

    const link = svg.append("g")
        .attr("stroke", "#999")
        .attr("stroke-opacity", 0.6)
        .selectAll("line")
        .data(links)
        .join("line")
        .attr("stroke-width", d => Math.sqrt(d.value) / 10 || 1);

    const node = svg.append("g")
        .attr("stroke", "#fff")
        .attr("stroke-width", 1.5)
        .selectAll("circle")
        .data(nodes)
        .join("circle")
        .attr("r", 5)
        .attr("fill", "#69b3a2")
        .call(drag(simulation));

    node.append("title")
        .text(d => d.id);

    simulation.on("tick", () => {
        link
            .attr("x1", d => d.source.x)
            .attr("y1", d => d.source.y)
            .attr("x2", d => d.target.x)
            .attr("y2", d => d.target.y);

        node
            .attr("cx", d => d.x)
            .attr("cy", d => d.y);
    });
}

function drag(simulation) {
    function dragstarted(event) {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        event.subject.fx = event.subject.x;
        event.subject.fy = event.subject.y;
    }

    function dragged(event) {
        event.subject.fx = event.x;
        event.subject.fy = event.y;
    }

    function dragended(event) {
        if (!event.active) simulation.alphaTarget(0);
        event.subject.fx = null;
        event.subject.fy = null;
    }

    return d3.drag()
        .on("start", dragstarted)
        .on("drag", dragged)
        .on("end", dragended);
}

function renderLineChart(svg, data, width, height, margin) {
    if (!data || data.length === 0) return;

    const keys = Object.keys(data[0]);
    // Naive heuristic: try to find a key with "date", "year", "time" or use first string
    const xKey = keys.find(k => /date|year|time/i.test(k)) || keys.find(k => typeof data[0][k] === 'string') || keys[0];
    const yKey = keys.find(k => typeof data[0][k] === 'number') || keys[1];

    if (!xKey || !yKey) {
         document.getElementById('viz-container').innerHTML = `Error: Need one X (time/category) and one Y (number) column. Found ${keys.join(',')}`;
         return;
    }

    const x = d3.scalePoint()
        .domain(data.map(d => d[xKey]))
        .range([margin.left, width - margin.right]);

    const y = d3.scaleLinear()
        .domain([0, d3.max(data, d => d[yKey])]).nice()
        .range([height - margin.bottom, margin.top]);

    svg.append("path")
        .datum(data)
        .attr("fill", "none")
        .attr("stroke", "steelblue")
        .attr("stroke-width", 1.5)
        .attr("d", d3.line()
            .x(d => x(d[xKey]))
            .y(d => y(d[yKey]))
        );

    svg.append("g")
        .attr("transform", `translate(0,${height - margin.bottom})`)
        .call(d3.axisBottom(x).tickFormat(d => d.length > 10 ? d.substring(0,10)+'...' : d))
        .selectAll("text")
        .style("text-anchor", "end")
        .attr("transform", "rotate(-45)");

    svg.append("g")
        .attr("transform", `translate(${margin.left},0)`)
        .call(d3.axisLeft(y));
        
    // Add dots
    svg.selectAll(".dot")
      .data(data)
      .enter().append("circle") 
        .attr("class", "dot") 
        .attr("cx", d => x(d[xKey]))
        .attr("cy", d => y(d[yKey]))
        .attr("r", 3)
        .attr("fill", "steelblue")
        .append("title").text(d => `${d[xKey]}: ${d[yKey]}`);
}

function renderScatterChart(svg, data, width, height, margin) {
    if (!data || data.length === 0) return;

    const keys = Object.keys(data[0]);
    // Need two numeric columns preferably
    const numKeys = keys.filter(k => typeof data[0][k] === 'number');
    
    let xKey, yKey, labelKey;
    
    if (numKeys.length >= 2) {
        xKey = numKeys[0];
        yKey = numKeys[1];
        labelKey = keys.find(k => !numKeys.includes(k) && typeof data[0][k] === 'string');
    } else {
        xKey = keys[0];
        yKey = numKeys[0] || keys[1];
    }

    if (!xKey || !yKey) return;

    const x = d3.scaleLinear()
        .domain(d3.extent(data, d => d[xKey])).nice()
        .range([margin.left, width - margin.right]);

    const y = d3.scaleLinear()
        .domain(d3.extent(data, d => d[yKey])).nice()
        .range([height - margin.bottom, margin.top]);

    svg.append("g")
        .attr("transform", `translate(0,${height - margin.bottom})`)
        .call(d3.axisBottom(x));

    svg.append("g")
        .attr("transform", `translate(${margin.left},0)`)
        .call(d3.axisLeft(y));
        
    // Labels
    svg.append("text")
        .attr("text-anchor", "end")
        .attr("x", width/2 + margin.left)
        .attr("y", height - 5)
        .text(xKey);

    svg.append("text")
        .attr("text-anchor", "end")
        .attr("transform", "rotate(-90)")
        .attr("y", 15)
        .attr("x", -margin.top - height/2 + 20)
        .text(yKey);

    svg.append('g')
        .selectAll("circle")
        .data(data)
        .join("circle")
        .attr("cx", d => x(d[xKey]))
        .attr("cy", d => y(d[yKey]))
        .attr("r", 4)
        .style("fill", "#69b3a2")
        .style("opacity", 0.7)
        .append("title").text(d => labelKey ? `${d[labelKey]}: (${d[xKey]}, ${d[yKey]})` : `(${d[xKey]}, ${d[yKey]})`);
}
