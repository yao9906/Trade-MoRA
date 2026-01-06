from flask import Flask, request, jsonify, Response, stream_with_context
from flask_cors import CORS
import os
from data_processor import DataProcessor
from agent import Agent

app = Flask(__name__)
CORS(app)

data_processor = DataProcessor()
agent = Agent(data_processor)

UPLOAD_FOLDER = '../data'
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

@app.route('/upload', methods=['POST'])
def upload_file():
    try:
        if 'file' not in request.files:
            return jsonify({"error": "No file part"}), 400
        file = request.files['file']
        if file.filename == '':
            return jsonify({"error": "No selected file"}), 400
        
        file_path = os.path.join(UPLOAD_FOLDER, file.filename)
        file.save(file_path)
        
        success, info = data_processor.load_csv(file_path)
        if success:
            try:
                summary = data_processor.get_data_summary()
                return jsonify({"message": "File uploaded successfully", "summary": summary})
            except Exception as e:
                return jsonify({"error": f"Error generating summary: {str(e)}"}), 500
        else:
            return jsonify({"error": info}), 500
    except Exception as e:
        return jsonify({"error": f"Unexpected server error: {str(e)}"}), 500

@app.route('/recommend_tasks', methods=['POST'])
def recommend_tasks():
    data = request.json
    goal = data.get('goal')
    if not goal:
        return jsonify({"error": "No goal provided"}), 400
    
    tasks = agent.recommend_tasks(goal)
    return jsonify(tasks)

@app.route('/execute_task', methods=['POST'])
def execute_task():
    data = request.json
    task = data.get('task')
    if not task:
        return jsonify({"error": "No task provided"}), 400
    
    def generate():
        for update in agent.execute_task_stream(task):
            yield f"data: {update}\n\n"
            
    return Response(stream_with_context(generate()), mimetype='text/event-stream')

@app.route('/decompose_task', methods=['POST'])
def decompose_task():
    data = request.json
    task = data.get('task')
    result_summary = data.get('result_summary')
    
    if not task:
        return jsonify({"error": "No task provided"}), 400
        
    result = agent.decompose_task(task, result_summary)
    return jsonify(result)

if __name__ == '__main__':
    app.run(debug=True, port=5000)
