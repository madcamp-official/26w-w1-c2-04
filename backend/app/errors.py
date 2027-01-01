"""모든 오류를 {"success": false, "data": null, "error": {"code", "message"}} 모양으로 보낸다."""
import psycopg
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str):
        self.status, self.code, self.message = status, code, message


def _response(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        {"success": False, "data": None, "error": {"code": code, "message": message}},
        status_code=status,
    )


def add_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def api_error(request: Request, exc: ApiError):
        return _response(exc.status, exc.code, exc.message)

    @app.exception_handler(RequestValidationError)
    async def invalid_input(request: Request, exc: RequestValidationError):
        names = ", ".join(str(e["loc"][-1]) for e in exc.errors())
        return _response(422, "INVALID_INPUT", f"입력값을 확인해 주세요: {names}")

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException):
        if exc.status_code == 404:
            return _response(404, "NOT_FOUND", "찾을 수 없습니다.")
        return _response(exc.status_code, "HTTP_ERROR", str(exc.detail))

    @app.exception_handler(psycopg.OperationalError)
    async def database_down(request: Request, exc: psycopg.OperationalError):
        return _response(503, "SERVICE_UNAVAILABLE", "서비스에 일시적으로 연결할 수 없습니다.")

    @app.exception_handler(Exception)
    async def server_error(request: Request, exc: Exception):
        return _response(500, "INTERNAL_ERROR", "서버 오류가 발생했습니다.")
