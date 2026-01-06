from llm_service import call_llm
import json
import pandas as pd
import numpy as np

class Agent:
    def __init__(self, data_processor):
        self.data_processor = data_processor

    def _parse_json(self, text):
        if text is None:
            return None
            
        try:
            # Try to find JSON block
            if "```json" in text:
                text = text.split("```json")[1].split("```")[0]
            elif "```" in text:
                text = text.split("```")[1].split("```")[0]
            
            text = text.strip()
            return json.loads(text)
        except Exception as e:
            # Fallback: try to clean up common LLM JSON errors
            try:
                import re
                # Fix: "key": \"value\" -> "key": "value"
                # Look for \" at the start of a value (after :)
                text_clean = re.sub(r':\s*\\"', ': "', text)
                # Look for \" at the end of a value (before , or })
                text_clean = re.sub(r'\\"\s*,', '",', text_clean)
                text_clean = re.sub(r'\\"\s*}', '"}', text_clean)
                return json.loads(text_clean)
            except:
                pass

            try:
                # Better approach: use ast.literal_eval if it looks like a python dict
                import ast
                # Replace JSON null/true/false with Python None/True/False
                text_py = text.replace("null", "None").replace("true", "True").replace("false", "False")
                return ast.literal_eval(text_py)
            except:
                pass
            
            print(f"JSON Parse Error: {e}, Text: {text}")
            return None

    def recommend_tasks(self, goal):
        summary = self.data_processor.get_data_summary()
        if not summary:
            return {"error": "No data loaded."}

        prompt = f"""
        You are a data analysis expert.
        Goal: "{goal}"
        Data Summary: {json.dumps(summary, indent=2)}
        
        Recommend 3 exploratory tasks to achieve this goal.
        Return a JSON array of objects with these keys:
        - label: Short title
        - description: Detailed description
        - analysisType: One of [trend, correlation, distribution, network, outlier, comparison]
        - dataVariables: List of column names involved
        """
        
        response = call_llm(prompt)
        tasks = self._parse_json(response)
        return tasks if isinstance(tasks, list) else []

    def execute_task_stream(self, task):
        yield json.dumps({"progress": 10, "message": "Analyzing task requirements..."})
        
        summary = self.data_processor.get_data_summary()
        
        yield json.dumps({"progress": 30, "message": "Generating analysis code..."})
        
        prompt = f"""
        You are a data visualization expert.
        Task: "{task.get('label')}"
        Description: "{task.get('description')}"
        Data Summary: {json.dumps(summary, indent=2)}
        
        Generate Python pandas code to prepare data for a D3.js visualization.
        1. The dataframe is available as 'df'.
        2. The code must assign the processed data to a variable named 'result'.
        3. 'result' must be a list of dictionaries (records).
        4. Also provide a 'visualization_type' (bar, line, network, scatter).
        5. Provide a short 'insight' text summarizing what this analysis might show.
        
        CRITICAL REQUIREMENTS:
        - If visualization_type is 'network', the data MUST have columns named 'source' and 'target' (and optionally 'value').
          Example: Rename your columns to 'source' and 'target'.
        - If visualization_type is 'bar' or 'line', ensure appropriate x and y columns are present.

        IMPORTANT: Return ONLY valid JSON. Do not escape quotes for keys or simple string values.
        Example:
        {{
            "python_code": "import pandas as pd...",
            "visualization_type": "bar",
            "insight": "The data shows..."
        }}
        """
        
        response = call_llm(prompt)
        plan = self._parse_json(response)
        
        if not plan:
            yield json.dumps({"error": "Failed to generate plan"})
            return
            
        yield json.dumps({"progress": 60, "message": "Executing data processing..."})
        
        # Execute code
        code = plan.get("python_code", "")
        data_result = self.data_processor.query_data(code)
        
        yield json.dumps({"progress": 80, "message": "Formatting results..."})
        
        # Handle data result
        if isinstance(data_result, pd.Series):
            data_result = data_result.reset_index()

        if hasattr(data_result, 'to_dict'):
            if isinstance(data_result, pd.DataFrame):
                # Ensure column names are strings
                data_result.columns = data_result.columns.astype(str)

            data_result = data_result.replace([np.inf, -np.inf], np.nan)
            data_result = data_result.astype(object).where(pd.notnull(data_result), None)
            data_result = data_result.to_dict(orient='records')
        elif isinstance(data_result, str) and "Error" in data_result:
             yield json.dumps({"error": data_result})
             return

        result = {
            "data": data_result,
            "visualization_type": plan.get("visualization_type"),
            "insight": plan.get("insight")
        }
        
        yield json.dumps({"progress": 100, "message": "Complete", "result": result})

    def decompose_task(self, task, result_summary):
        prompt = f"""
        Evaluate the completion of this task: "{task.get('label')}".
        Result Summary: {str(result_summary)[:500]}...
        
        Return a JSON object with:
        - "score": integer (1-10)
        - "explanation": string
        - "subtasks": list of objects (if score < 10). Each subtask MUST have:
            - "label": strictly required, short title
            - "description": detailed description
            - "analysisType": type of analysis
        """
        
        response = call_llm(prompt)
        result = self._parse_json(response)
        
        if not result:
            return {"score": 0, "explanation": "Analysis failed or parsing error.", "subtasks": []}
            
        return result
