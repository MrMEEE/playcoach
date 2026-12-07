from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .auth import router as auth_router
from .db import init_db
from .shares import router as shares_router
from .sync import router as sync_router

app = FastAPI(
    title="PlayCoach API",
    description="Accounts, sync, sharing and push notifications for PlayCoach.",
    version="0.2.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

init_db()

app.include_router(auth_router)
app.include_router(sync_router)
app.include_router(shares_router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
