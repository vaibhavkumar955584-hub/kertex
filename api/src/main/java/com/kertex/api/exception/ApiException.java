package com.kertex.api.exception;

import org.springframework.http.HttpStatus;

public class ApiException extends RuntimeException {
    private final String code;
    private final HttpStatus status;

    public ApiException(String code, HttpStatus status, String message) {
        super(message);
        this.code = code;
        this.status = status;
    }

    public String getCode() {
        return code;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public static ApiException badRequest(String code, String message) {
        return new ApiException(code, HttpStatus.BAD_REQUEST, message);
    }

    public static ApiException unauthorized(String code, String message) {
        return new ApiException(code, HttpStatus.UNAUTHORIZED, message);
    }

    public static ApiException forbidden(String code, String message) {
        return new ApiException(code, HttpStatus.FORBIDDEN, message);
    }

    public static ApiException notFound(String code, String message) {
        return new ApiException(code, HttpStatus.NOT_FOUND, message);
    }

    public static ApiException conflict(String code, String message) {
        return new ApiException(code, HttpStatus.CONFLICT, message);
    }

    public static ApiException tooManyRequests(String code, String message) {
        return new ApiException(code, HttpStatus.TOO_MANY_REQUESTS, message);
    }
}
