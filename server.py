# -*- coding: utf-8 -*-
# Guess the Drawing backend: proxy for Zhipu vision API recognition and hide API Key.
import os
import re
import base64
import json
import uuid
from flask import Flask, request, jsonify, send_from_directory, Response
from flask_cors import CORS

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

try:
    import requests
except ImportError:
    requests = None

app = Flask(__name__, static_folder='.', static_url_path='')
CORS(app)

ZHIPU_API_KEY = os.environ.get('ZHIPU_API_KEY', '')
ZHIPU_API_URL = 'https://open.bigmodel.cn/api/paas/v4/chat/completions'
MODEL = 'glm-4v-flash'
PUBLIC_URL = (os.environ.get('PUBLIC_URL') or '').rstrip('/')

_temp_images = {}


def guess_drawing(image_base64_or_data_url):
    if not ZHIPU_API_KEY:
        return None, 'Missing ZHIPU_API_KEY. Please set it in .env or environment variables.'
    if not requests:
        return None, 'Please install dependencies: pip install requests'

    if image_base64_or_data_url.startswith('data:'):
        b64 = image_base64_or_data_url.split(',', 1)[-1].strip()
    else:
        b64 = image_base64_or_data_url.strip()

    try:
        raw = base64.b64decode(b64)
    except Exception as e:
        return None, 'Image base64 decode failed: ' + str(e)

    temp_id = None
    if PUBLIC_URL:
        temp_id = str(uuid.uuid4())
        _temp_images[temp_id] = raw
        image_url = PUBLIC_URL + '/temp/' + temp_id + '.png'
    else:
        image_url = 'data:image/png;base64,' + b64

    prompt = (
        'This is a user-drawn line drawing/doodle on a white background. Please look only at the image and answer in English: what is drawn? '
        'Answer with a single word or a short phrase (for example: cat, sun, house, car, tree, umbrella), do not add punctuation or explanation. '
        'If it is impossible to tell, answer: unrecognizable.'
    )

    payload = {
        'model': MODEL,
        'messages': [
            {
                'role': 'user',
                'content': [
                    {'type': 'image_url', 'image_url': {'url': image_url}},
                    {'type': 'text', 'text': prompt}
                ]
            }
        ],
        'max_tokens': 64,
        'temperature': 0.2
    }

    headers = {
        'Authorization': 'Bearer ' + ZHIPU_API_KEY,
        'Content-Type': 'application/json'
    }

    try:
        r = requests.post(ZHIPU_API_URL, headers=headers, json=payload, timeout=30)
        data = r.json()
    except requests.exceptions.Timeout:
        if temp_id:
            _temp_images.pop(temp_id, None)
        return None, 'Zhipu API request timed out'
    except requests.exceptions.RequestException as e:
        if temp_id:
            _temp_images.pop(temp_id, None)
        return None, 'Request failed: ' + str(e)
    except json.JSONDecodeError:
        if temp_id:
            _temp_images.pop(temp_id, None)
        return None, 'Response parsing failed'

    if r.status_code != 200:
        if temp_id:
            _temp_images.pop(temp_id, None)
        err = data.get('error', {}) if isinstance(data, dict) else {}
        msg = err.get('message', data.get('message', r.text))
        return None, 'Zhipu API error(%s): %s' % (r.status_code, msg)

    choices = data.get('choices')
    if not choices or not choices[0].get('message', {}).get('content'):
        return None, 'Zhipu returned empty content'

    text = (choices[0]['message']['content'] or '').strip()
    text = re.sub(r'[。.]+$', '', text.split('\n')[0].strip())
    if not text or text.lower() in ('unrecognizable', 'unable to recognize', 'cannot recognize'):
        if temp_id:
            _temp_images.pop(temp_id, None)
        return None, 'Unable to recognize content'

    if temp_id:
        _temp_images.pop(temp_id, None)
    return {'label': text, 'confidence': 0.9}, None


@app.route('/temp/<tid>.png')
def serve_temp_image(tid):
    raw = _temp_images.pop(tid, None)
    if raw is None:
        return '', 404
    return Response(raw, mimetype='image/png')


@app.route('/api/guess', methods=['POST'])
def api_guess():
    body = request.get_json(force=True, silent=True) or {}
    image = body.get('image') or body.get('image_base64')
    if not image:
        return jsonify({'error': 'Missing image field'}), 400

    result, err = guess_drawing(image)
    if err:
        return jsonify({'error': err}), 200

    return jsonify({'label': result['label'], 'confidence': result.get('confidence', 0.9)})


@app.route('/')
def index():
    return send_from_directory('.', 'index.html')


@app.route('/<path:path>')
def static_files(path):
    if os.path.isfile(path):
        return send_from_directory('.', path)
    return send_from_directory('.', 'index.html')


if __name__ == '__main__':
    if not ZHIPU_API_KEY:
        print('Warning: ZHIPU_API_KEY is not set, recognition requests will fail.')
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=os.environ.get('FLASK_DEBUG') == '1')
