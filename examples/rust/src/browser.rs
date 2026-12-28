use axum::{
    Router,
    extract::Path,
    http::{StatusCode, header::CONTENT_TYPE},
    response::{Html, IntoResponse, Response},
    routing::get,
};

pub fn serve(router: Router) -> Router {
    router
        .route("/", get(demo))
        .route("/assets/{*path}", get(assets))
}

async fn demo() -> Html<&'static str> {
    Html(include_str!("../web/index.html"))
}

async fn assets(Path(path): Path<String>) -> Response {
    let (content_type, body) = match path.as_str() {
        "demo.css" => ("text/css; charset=utf-8", include_str!("../web/demo.css")),
        "examples/rust/web/demo.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../web/dist/examples/rust/web/demo.js"),
        ),
        "examples/rust/web/deployment-demo.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../web/dist/examples/rust/web/deployment-demo.js"),
        ),
        "examples/rust/web/failure-demo.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../web/dist/examples/rust/web/failure-demo.js"),
        ),
        "examples/rust/consumer/contracts.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../web/dist/examples/rust/consumer/contracts.js"),
        ),
        "examples/rust/consumer/deployment-policy.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../web/dist/examples/rust/consumer/deployment-policy.js"),
        ),
        "examples/rust/consumer/documents.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../web/dist/examples/rust/consumer/documents.js"),
        ),
        "examples/rust/consumer/preferences.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../web/dist/examples/rust/consumer/preferences.js"),
        ),
        "src/index.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../web/dist/src/index.js"),
        ),
        "src/identity.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../web/dist/src/identity.js"),
        ),
        "src/collections.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../web/dist/src/collections.js"),
        ),
        "src/expectation.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../web/dist/src/expectation.js"),
        ),
        "src/configuration.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../web/dist/src/configuration.js"),
        ),
        "src/matrix.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../web/dist/src/matrix.js"),
        ),
        "src/schema.js" => (
            "text/javascript; charset=utf-8",
            include_str!("../web/dist/src/schema.js"),
        ),
        _ => return StatusCode::NOT_FOUND.into_response(),
    };

    ([(CONTENT_TYPE, content_type)], body).into_response()
}
