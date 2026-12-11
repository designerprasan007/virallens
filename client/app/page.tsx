"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

type User = { id: string; email: string; name?: string };
type ChatMessage = {
  id: string;
  content: string;
  createdAt: string;
  sender?: string;
};
type UploadedFile = {
  id: string;
  name: string;
  size: number;
  type: string;
  createdAt?: string;
  status?: "queued" | "processing" | "ready" | "failed";
  error?: string;
};

class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "same-origin" });
  const text = await response.text();
  let payload: unknown = {};
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      if (response.ok) throw new Error("The server returned an invalid response.");
      payload = { error: text };
    }
  }
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload &&
      typeof payload.error === "string"
        ? payload.error
        : "Something went wrong. Please try again.";
    throw new ApiError(message, response.status);
  }
  return payload as T;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [chatText, setChatText] = useState("");
  const [chatError, setChatError] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [uploadBusy, setUploadBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const chatEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    let active = true;
    void request<{ user: User }>("/api/auth/me")
      .then(async (result) => {
        if (!active) return;
        setUser(result.user);
        try {
          const [messageResult, fileResult] = await Promise.all([
            request<{ messages: ChatMessage[] }>("/api/chat/messages"),
            request<{ files: UploadedFile[] }>("/api/files")
          ]);
          if (!active) return;
          setMessages(messageResult.messages);
          setFiles(fileResult.files);
        } catch (error) {
          if (active) {
            setChatError(error instanceof Error ? error.message : "Could not load your workspace.");
          }
        }
      })
      .catch((error: unknown) => {
        if (!active || (error instanceof ApiError && error.status === 401)) return;
        setAuthError(error instanceof Error ? error.message : "Could not restore your session.");
      });
    return () => {
      active = false;
    };
  }, []);

  const hasPendingFiles = files.some(
    (file) => file.status === "queued" || file.status === "processing"
  );
  useEffect(() => {
    if (!user || !hasPendingFiles) return;
    const interval = window.setInterval(() => {
      void request<{ files: UploadedFile[] }>("/api/files")
        .then((result) => setFiles(result.files))
        .catch((error: unknown) => {
          setUploadError(error instanceof Error ? error.message : "Could not refresh file status.");
        });
    }, 3000);
    return () => window.clearInterval(interval);
  }, [user, hasPendingFiles]);

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError("");
    setAuthBusy(true);
    const values = new FormData(event.currentTarget);
    const body: Record<string, string> = {
      email: String(values.get("email") ?? ""),
      password: String(values.get("password") ?? "")
    };
    if (authMode === "signup") body.name = String(values.get("name") ?? "");

    try {
      const result = await request<{ user: User }>(`/api/auth/${authMode}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body)
      });
      if (!result.user) throw new Error("The backend did not return a user.");
      setUser(result.user);
      try {
        const [messageResult, fileResult] = await Promise.all([
          request<{ messages: ChatMessage[] }>("/api/chat/messages"),
          request<{ files: UploadedFile[] }>("/api/files")
        ]);
        setMessages(messageResult.messages);
        setFiles(fileResult.files);
      } catch (error) {
        setChatError(error instanceof Error ? error.message : "Could not load your workspace.");
      }
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Could not sign in.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function uploadFile(file: File) {
    setUploadError("");
    setUploadBusy(true);
    const body = new FormData();
    body.append("file", file);
    try {
      const result = await request<{ file: UploadedFile }>("/api/files/upload", {
        method: "POST",
        body
      });
      if (!result.file) throw new Error("The backend did not return the uploaded file.");
      setFiles((existing) => [result.file, ...existing]);
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Could not upload this file.");
    } finally {
      setUploadBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = chatText.trim();
    if (!content || chatBusy) return;
    setChatError("");
    setChatBusy(true);
    setChatText("");
    try {
      const result = await request<{ messages: ChatMessage[] }>("/api/chat/messages", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content })
      });
      if (!result.messages?.length) throw new Error("The backend did not return the messages.");
      setMessages((existing) => [...existing, ...result.messages]);
    } catch (error) {
      setChatText(content);
      setChatError(error instanceof Error ? error.message : "Could not send your message.");
    } finally {
      setChatBusy(false);
    }
  }

  async function signOut() {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        setAuthError("Could not sign out. Please try again.");
        return;
      }
      setUser(null);
      setMessages([]);
      setFiles([]);
      setAuthError("");
    } catch {
      setAuthError("Could not sign out. Please try again.");
    }
  }

  if (!user) {
    return (
      <main className="auth-page">
        <div className="auth-decoration decoration-one" />
        <div className="auth-decoration decoration-two" />
        <section className="auth-card">
          <a className="brand auth-brand" href="/" aria-label="ViralLense home">
            <span className="brand-mark">V</span>
            <span>ViralLense</span>
          </a>
          <div className="auth-heading">
            <span className="eyebrow">YOUR SPACE, ALL TOGETHER</span>
            <h1>{authMode === "login" ? "Welcome back" : "Make room for good work"}</h1>
            <p>
              {authMode === "login"
                ? "Sign in to pick up where you left off."
                : "Create an account and bring your work together."}
            </p>
          </div>
          <form className="auth-form" onSubmit={handleAuth}>
            {authMode === "signup" && (
              <label>
                Your name
                <input name="name" type="text" placeholder="Alex Morgan" autoComplete="name" required />
              </label>
            )}
            <label>
              Email address
              <input name="email" type="email" placeholder="you@example.com" autoComplete="email" required />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                placeholder="At least 8 characters"
                autoComplete={authMode === "login" ? "current-password" : "new-password"}
                minLength={8}
                required
              />
            </label>
            {authError && <p className="inline-error" role="alert">{authError}</p>}
            <button className="primary-button auth-submit" type="submit" disabled={authBusy}>
              {authBusy ? "One moment..." : authMode === "login" ? "Sign in" : "Create account"}
              {!authBusy && <span aria-hidden="true">→</span>}
            </button>
          </form>
          <p className="auth-switch">
            {authMode === "login" ? "New to ViralLense?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === "login" ? "signup" : "login");
                setAuthError("");
              }}
            >
              {authMode === "login" ? "Create an account" : "Sign in"}
            </button>
          </p>
          <p className="auth-footnote">A calmer place to share, chat, and get things done.</p>
        </section>
      </main>
    );
  }

  const displayName = user.name?.trim() || user.email.split("@")[0];
  return (
    <main className="workspace">
      <aside className="sidebar">
        <a className="brand sidebar-brand" href="/" aria-label="ViralLense home">
          <span className="brand-mark">V</span>
          <span>ViralLense</span>
        </a>
        <div className="workspace-label">YOUR WORKSPACE</div>
        <button className="nav-item active" type="button">
          <span className="nav-icon">◫</span> Overview
        </button>
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <span className="note-spark">✳</span>
            <p>Good things happen when everything comes together.</p>
          </div>
          <div className="account-row">
            <div className="avatar">{displayName.slice(0, 1).toUpperCase()}</div>
            <div className="account-details">
              <strong>{displayName}</strong>
              <span>{user.email}</span>
            </div>
            <button className="signout-button" onClick={signOut} type="button" aria-label="Sign out" title="Sign out">
              ↗
            </button>
          </div>
        </div>
      </aside>

      <section className="main-content">
        <header className="page-header">
          <div>
            <span className="eyebrow">YOUR WORKSPACE</span>
            <h1>Good to see you, {displayName} <span className="wave">✳</span></h1>
            <p>Everything you need, right where you need it.</p>
          </div>
          <div className="today-pill"><span /> Your space is ready</div>
        </header>

        <div className="dashboard-grid">
          <section className="panel files-panel">
            <div className="panel-heading">
              <div>
                <span className="section-kicker">KEEP IT TOGETHER</span>
                <h2>Your files</h2>
              </div>
              <span className="count-pill">{files.length}</span>
            </div>
            <p className="panel-description">A home for the things you&apos;re working on.</p>
            <div
              className={`upload-zone${dragging ? " is-dragging" : ""}`}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                const file = event.dataTransfer.files[0];
                if (file) void uploadFile(file);
              }}
            >
              <input
                ref={fileInput}
                type="file"
                accept="application/pdf,.pdf"
                className="visually-hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void uploadFile(file);
                }}
              />
              <div className="upload-icon">↑</div>
              <strong>{uploadBusy ? "Uploading your file..." : "Drop a file to add it"}</strong>
              <span>or <button type="button" onClick={() => fileInput.current?.click()} disabled={uploadBusy}>browse files</button></span>
              <small>PDF files up to 20 MB</small>
            </div>
            {uploadError && <p className="inline-error" role="alert">{uploadError}</p>}
            <div className="file-list">
              {files.length ? files.map((file) => (
                <div className="file-row" key={file.id}>
                  <div className="file-icon">▤</div>
                  <div className="file-info">
                    <strong>{file.name}</strong>
                    <span>
                      {formatSize(file.size)}
                      {file.status === "failed"
                        ? ` · failed${file.error ? `: ${file.error}` : ""}`
                        : file.status && file.status !== "ready"
                          ? ` · ${file.status}`
                          : ""}
                    </span>
                  </div>
                  <span className="file-check" aria-label="Uploaded">✓</span>
                </div>
              )) : (
                <div className="empty-files">
                  <span className="empty-file-icon">▧</span>
                  <strong>Your files will live here</strong>
                  <span>Upload something to get started.</span>
                </div>
              )}
            </div>
          </section>

          <section className="panel chat-panel">
            <div className="panel-heading">
              <div>
                <span className="section-kicker">THINK OUT LOUD</span>
                <h2>Your conversation</h2>
              </div>
              <span className="online-indicator"><i /> Ready</span>
            </div>
            <p className="panel-description">A little space to share what&apos;s on your mind.</p>
            <div className="chat-messages" aria-live="polite">
              {messages.length ? messages.map((message) => {
                const isOwn = message.sender === "user" || message.sender === user.id;
                return (
                  <div className={`message-row${isOwn ? " own-message" : ""}`} key={message.id}>
                    {!isOwn && <div className="message-avatar">V</div>}
                    <div className="message-content">
                      <div className="message-meta">
                        <strong>{isOwn ? "You" : message.sender || "ViralLense"}</strong>
                        <span>{message.createdAt ? new Date(message.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : ""}</span>
                      </div>
                      <p>{message.content}</p>
                    </div>
                  </div>
                );
              }) : (
                <div className="empty-chat">
                  <div className="chat-bubble-icon">···</div>
                  <strong>A fresh conversation</strong>
                  <span>Send a message to get things moving.</span>
                </div>
              )}
              {chatBusy && <div className="typing-indicator" aria-label="Sending message"><i /><i /><i /></div>}
              <div ref={chatEnd} />
            </div>
            {chatError && <p className="inline-error chat-error" role="alert">{chatError}</p>}
            <form className="chat-composer" onSubmit={sendMessage}>
              <input
                value={chatText}
                onChange={(event) => setChatText(event.target.value)}
                placeholder="Write a message..."
                aria-label="Write a message"
              />
              <button type="submit" aria-label="Send message" disabled={chatBusy || !chatText.trim()}>
                <span>↑</span>
              </button>
            </form>
            <div className="composer-hint">Keep it kind. Keep it curious.</div>
          </section>
        </div>
        <footer className="page-footer"><span>Made for good work.</span><span>ViralLense · YOUR SPACE, ALL TOGETHER</span></footer>
      </section>
    </main>
  );
}
