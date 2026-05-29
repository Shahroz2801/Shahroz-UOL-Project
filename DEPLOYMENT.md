# Deployment Notes

Set these environment variables on your hosting platform before publishing:

- `DB_HOST`
- `DB_PORT`
- `DB_USER`
- `DB_PASSWORD`
- `DB_NAME`
- `DB_SSL=true`
- `DB_CREATE_DATABASE=false`
- `GOOGLE_CLIENT_ID`
- `ALLOWED_ORIGINS`
- `PORT`
- `FLASK_DEBUG=0`

`ALLOWED_ORIGINS` should be your public site URL:

```text
https://electonic-project.edgeone.app
```

Do not upload Google `client_secret_*.json` files, `.env`, logs, `users.json`, or `__pycache__`.

For Google sign-in, add your final public domain to the Google Cloud Console OAuth JavaScript origins.

## Frontend API URL

If you upload only the HTML/CSS/JS files to a static host, signup and login will fail unless the Flask backend is hosted somewhere too.

Open `config.js` and set `apiBaseUrl` to the public backend URL:

```js
window.APP_CONFIG = {
    apiBaseUrl: "https://your-backend-domain.com"
};
```

If the same Flask app serves both the frontend and backend, leave `apiBaseUrl` empty.

Your backend `ALLOWED_ORIGINS` must include the public frontend URL, for example:

```text
https://electonic-project.edgeone.app
```

After deploying the backend, open this URL in your browser:

```text
https://your-backend-domain.com/api/health
```

It must return:

```json
{"status":"ok","success":true}
```

If this URL does not work, signup/login cannot work yet. Fix the backend deployment first, then set `config.js` `apiBaseUrl` to that working backend domain.

Keep hosting API tokens only in your hosting dashboard or local terminal environment. Do not put them in `config.js`, HTML, CSS, or JavaScript.

## Current EdgeOne Error

Your public frontend is:

```text
https://electonic-project.edgeone.app
```

That URL is serving static files. It is not running `app.py`, so this URL will fail unless a Python backend is deployed:

```text
https://electonic-project.edgeone.app/api/health
```

Deploy the Flask backend on a Python-capable host using:

```text
pip install -r requirements.txt
gunicorn wsgi:app
```

Then set `config.js` to the backend URL:

```js
window.APP_CONFIG = {
    apiBaseUrl: "https://your-python-backend-domain.com"
};
```
