import os

import uvicorn
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from api.auth import configure_logins
from api.errors import register_error_handlers
from api.paths import STATIC_DIR
from api.routes import router

app = FastAPI(title="EV Charging Bay Calculator", version="1.0.0")

# Serve static files (HTML, CSS, JS)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
app.include_router(router)
register_error_handlers(app)
configure_logins(app, os.environ)


if __name__ == "__main__":
    # Bind to localhost by default; set HOST=0.0.0.0 to expose on the network.
    uvicorn.run(
        app,
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", "8000")),
    )
