import os
from google import genai
from google.genai import types

# ==========================================
# 配置区域
# ==========================================
# 请将您的 Gemini API Key 填入下方引号中
API_KEY = "AIzaSyAldud7TjjZ3tVwETbam31MNbX382YL3mc" 

# 如果您设置了环境变量 GEMINI_API_KEY，则优先使用环境变量
if os.environ.get("GEMINI_API_KEY"):
    API_KEY = os.environ.get("GEMINI_API_KEY")

# 模型名称 (例如: gemini-2.0-flash-exp, gemini-1.5-flash, gemini-3.0-flash)
MODEL = "gemini-2.5-flash" 

# ==========================================
# 代理设置 (可选)
# ==========================================
# 如果您的服务器无法直接连接 Google，且您通过 SSH 反向隧道将本地代理映射到了服务器
# 请在此处填入代理地址，例如 "http://127.0.0.1:7890"
PROXY_URL = "http://127.0.0.1:10809"  

if PROXY_URL:
    os.environ["http_proxy"] = PROXY_URL
    os.environ["https_proxy"] = PROXY_URL
# ==========================================

def call_llm(prompt, system_prompt=None):
    """
    调用 Google Gemini 模型生成回复
    """
    if API_KEY == "YOUR_API_KEY_HERE" or not API_KEY:
        print("Error: Gemini API Key is not configured in llm_service.py")
        return None

    try:
        client = genai.Client(api_key=API_KEY)
        
        # 配置生成参数
        config = types.GenerateContentConfig(
            temperature=0.7,
            top_p=0.95,
            top_k=40,
            max_output_tokens=8192,
            response_mime_type="text/plain",
        )
        
        # 如果有系统提示词，添加到配置中
        if system_prompt:
            config.system_instruction = system_prompt

        response = client.models.generate_content(
            model=MODEL,
            contents=prompt,
            config=config
        )
        
        return response.text

    except Exception as e:
        print(f"Error calling Gemini LLM: {e}")
        if "Connection refused" in str(e):
            print(f"!!! PROXY ERROR: Could not connect to proxy at {PROXY_URL}")
            print("Please check if your SSH reverse tunnel is active.")
            print("Run this on your LOCAL machine: ssh -R 10809:127.0.0.1:10809 user@server_ip")
        elif "Remote end closed connection" in str(e) or "ProxyError" in str(e):
             print(f"!!! PROXY ERROR: Connected to proxy but connection failed.")
             print("Possible causes:")
             print("1. Protocol mismatch (HTTP vs SOCKS). Ensure you are mapping to the HTTP port of your proxy.")
             print("2. Your local proxy might be rejecting the connection.")
        return None
