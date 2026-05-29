"""文生图 Demo API 服务入口。

Usage:
    cd backend && python sign_server.py
"""

import uvicorn
from fastapi import FastAPI

from app.api.sign_api import app as sign_app
from app.api.beautify_api import app as beautify_app

main_app = FastAPI(title="标牌生成服务", version="0.2.0")


@main_app.get("/health")
def health():
    return {"status": "ok"}


main_app.mount("/sign", sign_app)
main_app.mount("/beautify", beautify_app)

if __name__ == "__main__":
    uvicorn.run(
        "sign_server:main_app",
        host="0.0.0.0",
        port=8003,
        reload=True,
    )
