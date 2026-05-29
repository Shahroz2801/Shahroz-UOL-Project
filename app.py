"""Flask backend for the project."""

import json
import os
from urllib.parse import urlencode
from urllib.request import urlopen

from flask import Flask, jsonify, request, send_from_directory
from db import (
    create_google_user,
    create_order,
    create_user,
    get_user_by_email,
    get_user_by_username,
    initialize_database,
    save_contact,
    verify_user,
)

app = Flask(__name__, static_folder='.', static_url_path='')

initialize_database()

GOOGLE_CLIENT_SECRET_FILE = os.environ.get('GOOGLE_CLIENT_SECRET_FILE', '')
DEFAULT_LOCAL_ORIGINS = 'http://127.0.0.1:5000,http://localhost:5000'
ALLOWED_ORIGINS = {
    origin.strip()
    for origin in os.environ.get('ALLOWED_ORIGINS', DEFAULT_LOCAL_ORIGINS).split(',')
    if origin.strip()
}

if os.environ.get('ALLOW_FILE_ORIGIN') == '1':
    ALLOWED_ORIGINS.add('null')


@app.after_request
def add_local_cors_headers(response):
    origin = request.headers.get('Origin')
    if origin:
        if origin in ALLOWED_ORIGINS or origin.startswith('http://127.0.0.1:') or origin.startswith('http://localhost:') or origin.startswith('https://127.0.0.1:') or origin.startswith('https://localhost:'):
            response.headers['Access-Control-Allow-Origin'] = origin
            response.headers['Vary'] = 'Origin'
            response.headers['Access-Control-Allow-Headers'] = 'Content-Type'
            response.headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    return response


def get_google_client_id():
    """Load the public Google OAuth client ID from environment or a local credentials file."""
    env_client_id = os.environ.get('GOOGLE_CLIENT_ID')
    if env_client_id:
        return env_client_id
    if not GOOGLE_CLIENT_SECRET_FILE:
        return ''

    try:
        with open(GOOGLE_CLIENT_SECRET_FILE, encoding='utf-8') as credentials_file:
            credentials = json.load(credentials_file)
        return credentials.get('web', {}).get('client_id', '')
    except (OSError, json.JSONDecodeError):
        return ''


def verify_google_token(credential):
    """Validate a Google Identity Services ID token and return its user claims."""
    client_id = get_google_client_id()
    if not client_id:
        return None, 'Google sign-in is not configured'

    query = urlencode({'id_token': credential})
    try:
        with urlopen(f'https://oauth2.googleapis.com/tokeninfo?{query}', timeout=10) as response:
            claims = json.loads(response.read().decode('utf-8'))
    except Exception:
        return None, 'Could not verify Google sign-in'

    if claims.get('aud') != client_id:
        return None, 'Google token was issued for a different client'
    if claims.get('iss') not in ('accounts.google.com', 'https://accounts.google.com'):
        return None, 'Google token issuer is invalid'
    if claims.get('email_verified') != 'true':
        return None, 'Google account email is not verified'

    return claims, None


@app.route('/')
def index():
    return send_from_directory('.', 'index.html')


@app.route('/login')
def login_page():
    return send_from_directory('.', 'login.html')


@app.route('/api/login', methods=['POST'])
def api_login():
    data = request.get_json() or {}
    username = data.get('username', '').strip()
    password = data.get('password', '').strip()

    if not username or not password:
        return jsonify(success=False, error='Username and password are required'), 400

    user = verify_user(username, password)
    if user:
        return jsonify(success=True, user={'id': user['id'], 'username': user['username'], 'email': user['email']})
    return jsonify(success=False, error='Invalid username or password'), 401


@app.route('/api/signup', methods=['POST'])
def api_signup():
    data = request.get_json() or {}
    username = data.get('username', '').strip()
    password = data.get('password', '').strip()
    email = data.get('email', '').strip()

    if not username or not password or not email:
        return jsonify(success=False, error='Username, password, and email are required'), 400
    if len(password) < 6:
        return jsonify(success=False, error='Password must be at least 6 characters'), 400
    if get_user_by_username(username):
        return jsonify(success=False, error='Username already exists'), 409
    if get_user_by_email(email):
        return jsonify(success=False, error='Email already registered'), 409

    try:
        created = create_user(username, password, email)
        if not created:
            return jsonify(success=False, error='Username already exists'), 409
    except Exception:
        return jsonify(success=False, error='Could not create account'), 500

    return jsonify(success=True, user={'username': username, 'email': email})


@app.route('/api/google-config')
def api_google_config():
    client_id = get_google_client_id()
    if not client_id:
        return jsonify(success=False, error='Google sign-in is not configured'), 500
    return jsonify(success=True, clientId=client_id)


@app.route('/api/health')
def api_health():
    return jsonify(success=True, status='ok')


@app.route('/api/google-login', methods=['POST'])
def api_google_login():
    data = request.get_json() or {}
    credential = data.get('credential', '').strip()

    if not credential:
        return jsonify(success=False, error='Google sign-in credential is required'), 400

    claims, error = verify_google_token(credential)
    if error:
        return jsonify(success=False, error=error), 401

    email = claims.get('email', '').strip()
    name = claims.get('name', '').strip()
    if not email:
        return jsonify(success=False, error='Google account email is missing'), 400

    user = create_google_user(name, email)
    if not user:
        return jsonify(success=False, error='Could not create Google user'), 500

    return jsonify(success=True, user={'id': user['id'], 'username': user['username'], 'email': user['email']})


@app.route('/api/contact', methods=['POST'])
def api_contact():
    data = request.get_json() or {}
    name = data.get('name', '').strip()
    email = data.get('email', '').strip()
    message = data.get('message', '').strip()

    if not name or not email or not message:
        return jsonify(success=False, error='Name, email, and message are required'), 400

    saved = save_contact(name, email, message)
    if not saved:
        return jsonify(success=False, error='Could not save contact message'), 500

    return jsonify(success=True, message='Thank you for your message!')


@app.route('/api/order', methods=['POST'])
def api_order():
    data = request.get_json() or {}
    username = data.get('username', '').strip()
    customer_name = data.get('customerName', '').strip()
    email = data.get('email', '').strip()
    phone = data.get('phone', '').strip()
    address = data.get('address', '').strip()
    city = data.get('city', '').strip()
    zip_code = data.get('zip', '').strip()
    cart_items = data.get('cartItems') or []

    if not cart_items or not customer_name or not email or not phone or not address or not city or not zip_code:
        return jsonify(success=False, error='All order fields and cart items are required'), 400

    user = get_user_by_username(username) if username else None
    user_id = user['id'] if user else None
    order_id = create_order(user_id, username or customer_name, email, customer_name, phone, address, city, zip_code, cart_items)

    if not order_id:
        return jsonify(success=False, error='Could not save order'), 500

    return jsonify(success=True, orderId=order_id)


@app.route('/<path:path>')
def static_file(path):
    return send_from_directory('.', path)


if __name__ == '__main__':
    port = int(os.environ.get('PORT', '5000'))
    debug = os.environ.get('FLASK_DEBUG', '0') == '1'
    app.run(host='0.0.0.0', port=port, debug=debug)
