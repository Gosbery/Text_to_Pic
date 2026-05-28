"""文生图 API 路由。"""

from fastapi import FastAPI, HTTPException

from app.schemas.sign_schema import SignRequest, SignResponse
from app.services.sign_service import generate_sign

app = FastAPI(title="文生图 Demo", version="0.1.0")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/generate/sign", response_model=SignResponse)
def create_sign(request_data: SignRequest) -> SignResponse:
    """一句话生成广告物料图片。

    Args:
        request_data: SignRequest（prompt + 可选尺寸）。

    Returns:
        SignResponse（含 PNG 路径、HTML、render_data）。
    """
    try:
        return generate_sign(request_data)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"生成失败: {exc}")
