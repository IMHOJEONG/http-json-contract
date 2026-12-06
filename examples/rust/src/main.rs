use axum::{
    Json, Router,
    extract::Query,
    response::{IntoResponse, Response},
    routing::get,
};
use serde::{Deserialize, Serialize};

#[cfg(feature = "browser-demo")]
mod browser;

#[derive(Serialize)]
struct Document {
    id: &'static str,
    title: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    summary: Option<Option<&'static str>>,
}

async fn documents() -> Json<[Document; 3]> {
    Json([
        Document {
            id: "42",
            title: "Guide",
            summary: Some(Some("Intro")),
        },
        Document {
            id: "9007199254740993",
            title: "Large ID",
            summary: Some(None),
        },
        Document {
            id: "43",
            title: "Draft",
            summary: None,
        },
    ])
}

#[derive(Deserialize)]
struct PreferencesQuery {
    rename_field: Option<bool>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Preferences {
    locale: &'static str,
    email_notifications: bool,
}

#[derive(Serialize)]
struct RenamedPreferences {
    locale: &'static str,
    email_notifications: bool,
}

async fn preferences(Query(query): Query<PreferencesQuery>) -> Response {
    let prefs = Preferences {
        locale: "ko-KR",
        email_notifications: false,
    };

    if query.rename_field == Some(true) {
        Json(RenamedPreferences {
            locale: prefs.locale,
            email_notifications: prefs.email_notifications,
        })
        .into_response()
    } else {
        Json(prefs).into_response()
    }
}

#[tokio::main]
async fn main() -> std::io::Result<()> {
    let app = Router::new()
        .route("/documents", get(documents))
        .route("/preferences", get(preferences));
    #[cfg(feature = "browser-demo")]
    let app = browser::serve(app);
    let addr = std::env::var("BIND_ADDR").unwrap_or_else(|_| "127.0.0.1:0".to_owned());
    let listener = tokio::net::TcpListener::bind(addr).await?;
    println!("http://{}", listener.local_addr()?);
    axum::serve(listener, app).await
}
