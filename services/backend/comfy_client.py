import json
import os
import random
import time
from typing import Optional
import requests

from config import settings

COMFYUI_URL = settings.COMFYUI_URL
WORKFLOW_FILE = os.path.join(os.path.dirname(__file__), "workflow_api.json")

def generate_local_image(prompt_text: str, output_path: str) -> Optional[str]:
    """
    Submits a text prompt to ComfyUI, polls until completion, and downloads the image to output_path.
    Returns the filename if successful, None otherwise.
    """
    # 1. Load the workflow template
    if not os.path.exists(WORKFLOW_FILE):
        print(f"Workflow template not found at: {WORKFLOW_FILE}")
        return None
        
    with open(WORKFLOW_FILE, "r") as f:
        workflow = json.load(f)
        
    # 2. Modify positive prompt (Node 6) and randomize seed (Node 3)
    workflow["6"]["inputs"]["text"] = prompt_text
    workflow["3"]["inputs"]["seed"] = random.randint(1, 10000000)
    
    # 3. Submit prompt to ComfyUI
    try:
        res = requests.post(f"{COMFYUI_URL}/prompt", json={"prompt": workflow}, timeout=15)
        if res.status_code != 200:
            print(f"ComfyUI prompt error: {res.status_code} - {res.text}")
            return None
        prompt_id = res.json().get("prompt_id")
    except Exception as e:
        print(f"Failed to connect to ComfyUI at {COMFYUI_URL}: {str(e)}")
        return None
        
    # 4. Poll history endpoint until completed (maximum 480 seconds for CPU SD generation)
    print(f"Generated ComfyUI prompt_id: {prompt_id}. Waiting for CPU image generation...")
    max_attempts = 240  # 240 attempts of 2s = 8 minutes maximum
    for attempt in range(max_attempts):
        time.sleep(2)
        try:
            hist_res = requests.get(f"{COMFYUI_URL}/history/{prompt_id}", timeout=5)
            if hist_res.status_code == 200:
                history_data = hist_res.json()
                if prompt_id in history_data:
                    # Prompt finished!
                    outputs = history_data[prompt_id].get("outputs", {})
                    # Node 9 is the SaveImage node
                    save_image_node = outputs.get("9", {})
                    images = save_image_node.get("images", [])
                    if images:
                        filename = images[0].get("filename")
                        # Download image from ComfyUI
                        img_res = requests.get(
                            f"{COMFYUI_URL}/view", 
                            params={"filename": filename, "type": "output"}, 
                            timeout=15
                        )
                        if img_res.status_code == 200:
                            # Create directory path if it doesn't exist
                            os.makedirs(os.path.dirname(output_path), exist_ok=True)
                            # Write image to target output path
                            with open(output_path, "wb") as out_f:
                                out_f.write(img_res.content)
                            print(f"Successfully generated and saved local image to: {output_path}")
                            return filename
                        else:
                            print(f"Failed to download image from ComfyUI: {img_res.status_code}")
                            return None
            else:
                print(f"ComfyUI history endpoint error: {hist_res.status_code}")
        except Exception as poll_e:
            print(f"Error polling history: {str(poll_e)}")
            
    print(f"Timeout waiting for image generation for prompt: {prompt_text}")
    return None
