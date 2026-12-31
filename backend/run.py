"""Windows script, python -m backend.run and Render/Gunicorn entry point."""
if __package__:
    from .app import create_app
    from .app.local import local_app
else:
    from app import create_app
    from app.local import local_app

if __name__ == "__main__":
    local_app().run(host="127.0.0.1", port=5000, debug=False)
else:
    # Production must never fall back to a partially configured application.
    app = create_app()
