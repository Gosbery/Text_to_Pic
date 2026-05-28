"""文生图 Demo API 服务入口。

Usage:
    cd backend && python sign_server.py
"""

import uvicorn

if __name__ == "__main__":
    uvicorn.run(
        "app.api.sign_api:app",
        host="0.0.0.0",
        port=8003,
        reload=True,
    )
