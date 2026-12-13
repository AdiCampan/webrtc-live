// src/Login.js
import React, { useState } from "react";
import "./Login.css";

function Login({ onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    setLoading(true);
    try {
      const apiUrl = process.env.REACT_APP_API_URL || window.location.origin;

      const res = await fetch(`${apiUrl}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json();

      if (res.ok) {
        onLogin({ role: "broadcaster", token: data.token });
      } else {
        alert(data.message || "Usuario o contraseña incorrectos");
      }
    } catch (err) {
      console.error(err);
      alert("Error en el servidor");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      className="login-container"
      onSubmit={(e) => {
        e.preventDefault();
        handleLogin();
      }}
    >
      <h2>Acceso traductores</h2>
      <label htmlFor="login-user">Usuario</label>
      <input
        id="login-user"
        type="text"
        autoComplete="username"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
      />
      <label htmlFor="login-pass">Contraseña</label>
      <input
        id="login-pass"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <button type="submit" className="btn btn-primary" disabled={loading}>
        {loading ? "Validando..." : "Entrar"}
      </button>
    </form>
  );
}

export default Login;
