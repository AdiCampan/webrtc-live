// src/App.js
import React, { useEffect, useRef, useState } from "react";
import Broadcaster from "./Broadcaster";
import Listener from "./Listener";
import "./App.css";
import Countdown from "./Countdown";
import Login from "./Login";
import Motif from "./Motif";
import StitchMeter from "./StitchMeter";
import logo from "./Assets/logo2.webp";
import {
  MapPin,
  Phone,
  Mail,
  Globe,
  Youtube,
  MessageCircle,
} from "lucide-react";
import { FaApple, FaAndroid } from "react-icons/fa";
import {
  buildBroadcasterReregisterPayload,
  isServerShutdownMessage,
  parseServerShutdownRetryMs,
  shouldReregisterBroadcasterOnOpen,
} from "./signalingReconnect";

function App() {
  // WebSocket
  const [ws, setWs] = useState(null);
  const wsRef = useRef(null);
  const reconnectAttemptRef = useRef(0);
  const reconnectTimeoutRef = useRef(null);
  const keepaliveIntervalRef = useRef(null);

  // Fechas y estado de idiomas
  const [nextEvent, setNextEvent] = useState(null);
  const [activeLanguage, setActiveLanguage] = useState(null);
  const [activeLanguages, setActiveLanguages] = useState({
    es: false,
    en: false,
    ro: false,
  });
  const [listenerCounts, setListenerCounts] = useState({
    es: 0,
    en: 0,
    ro: 0,
  });
  const [listenerPlatformCounts, setListenerPlatformCounts] = useState({
    web: 0,
    android: 0,
    ios: 0,
    unknown: 0,
  });
  // Usuario logueado y rol
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null);
  // El acceso de traductores ya no está en la portada: se abre desde el pie o con #traductores
  const [showAccess, setShowAccess] = useState(
    () => typeof window !== "undefined" && window.location.hash === "#traductores"
  );

  // NUEVO ESTADO: reconexión WebSocket y broadcast
  const [reconnecting, setReconnecting] = useState(false);
  const broadcastingRef = useRef(false); // Para saber si estaba transmitiendo
  const lastBroadcastLangRef = useRef(null); // Guarda último idioma activo
  const lastReconnectAttemptRef = useRef(0); // Timestamp del último intento (no depende de timers)
  const serverShutdownReconnectRef = useRef(false);

  const [prevCount, setPrevCount] = useState(0);
  const [pop, setPop] = useState(false);

  const currentCount = listenerCounts[activeLanguage] || 0;
  const totalPlatformListeners =
    listenerPlatformCounts.web +
    listenerPlatformCounts.android +
    listenerPlatformCounts.ios +
    listenerPlatformCounts.unknown;
  const shouldShowPlatformCounts = totalPlatformListeners > 0;

  useEffect(() => {
    if (currentCount !== prevCount) {
      setPop(true);
      const timeout = setTimeout(() => setPop(false), 200);
      setPrevCount(currentCount);
      return () => clearTimeout(timeout);
    }
  }, [currentCount, prevCount]);

  // URL WebSocket
  const signalingUrl = (() => {
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    return `${protocol}://${window.location.host}`;
  })();

  // ----------------- Obtener fecha del próximo evento -----------------
  useEffect(() => {
    fetch("/next-event")
      .then((res) => res.json())
      .then((data) => setNextEvent(data.date))
      .catch((err) => console.error("Error al obtener la fecha:", err));
  }, []);

  const handleSetNextEvent = async (newDate) => {
    if (!user?.token || role?.role !== "broadcaster") {
      alert("Debes iniciar sesión como Broadcaster para modificar la fecha.");
      return;
    }

    try {
      const res = await fetch("/next-event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: newDate, token: user.token }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        alert("No se pudo actualizar la fecha. Inténtalo otra vez.");
        return;
      }

      // 🔹 Solo actualiza la fecha si el servidor lo confirmó
      setNextEvent(data.date);

      // 🔹 Mensaje de éxito con animación
      const box = document.createElement("div");
      box.className = "event-saved-toast";
      box.innerText = "¡Fecha guardada correctamente!";
      document.body.appendChild(box);

      setTimeout(() => {
        box.style.opacity = "0";
        setTimeout(() => box.remove(), 500);
      }, 2000);
    } catch (err) {
      alert("Error de conexión con el servidor.");
      console.error(err);
    }
  };

  const reregisterBroadcasterIfNeeded = (socket) => {
    if (
      !shouldReregisterBroadcasterOnOpen({
        role: role?.role,
        token: user?.token,
        wasBroadcasting: broadcastingRef.current,
        language: lastBroadcastLangRef.current,
      }) ||
      socket.readyState !== WebSocket.OPEN
    ) {
      return;
    }
    try {
      socket.send(
        JSON.stringify(
          buildBroadcasterReregisterPayload(
            lastBroadcastLangRef.current,
            user.token
          )
        )
      );
      console.log(
        "🔄 Broadcaster re-registrado automáticamente después de reconexión"
      );
    } catch (e) {
      console.warn("No se pudo re-registrar broadcaster en reconexión", e);
    }
  };

  const forceWebSocketReconnect = (url, delayMs = 0) => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    reconnectAttemptRef.current = 0;

    const reconnect = () => {
      if (wsRef.current) {
        try {
          wsRef.current.onopen = null;
          wsRef.current.onclose = null;
          wsRef.current.onerror = null;
          wsRef.current.onmessage = null;
          wsRef.current.close();
        } catch {}
        wsRef.current = null;
      }
      createWebSocket(url);
    };

    if (delayMs > 0) {
      reconnectTimeoutRef.current = setTimeout(() => {
        reconnectTimeoutRef.current = null;
        reconnect();
      }, delayMs);
      return;
    }
    reconnect();
  };

  // ----------------- WEBSOCKET -----------------
  const createWebSocket = (url) => {
    if (wsRef.current) {
      try {
        wsRef.current.onopen = null;
        wsRef.current.onclose = null;
        wsRef.current.onerror = null;
        wsRef.current.close();
      } catch {}
      wsRef.current = null;
    }

    setReconnecting(true); // Al crear un nuevo socket, estamos reconectando
    const socket = new WebSocket(url);
    wsRef.current = socket;
    setWs(socket);

    socket.onopen = () => {
      setReconnecting(false);
      console.log("✅ WebSocket conectado");
      reconnectAttemptRef.current = 0;
      startKeepalive();

      reregisterBroadcasterIfNeeded(socket);
    };

    socket.onclose = (ev) => {
      setReconnecting(true);
      console.warn("⚠️ WebSocket cerrado", ev);
      stopKeepalive();
      if (serverShutdownReconnectRef.current) {
        return;
      }
      scheduleReconnect(url);
      // NO ponemos ws a null aquí - mantenemos el socket anterior visible
      // para que el broadcaster no se oculte durante reconexión
      // setWs(null); // ❌ Comentado para mantener UI activa
    };

    socket.onerror = (err) => {
      setReconnecting(true);
      console.error("❌ Error WebSocket:", err);
      try {
        socket.close();
      } catch {}
    };
    // 🟢 ESCUCHAR ESTADO DE TRANSMISIONES ACTIVAS
    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        if (isServerShutdownMessage(data)) {
          const retryMs = parseServerShutdownRetryMs(data.retryAfterMs);
          console.warn(
            `🛑 Server shutdown notice, reconnecting in ${retryMs}ms…`
          );
          serverShutdownReconnectRef.current = true;
          setReconnecting(true);
          stopKeepalive();
          if (reconnectTimeoutRef.current) {
            clearTimeout(reconnectTimeoutRef.current);
            reconnectTimeoutRef.current = null;
          }
          reconnectAttemptRef.current = 0;
          reconnectTimeoutRef.current = setTimeout(() => {
            reconnectTimeoutRef.current = null;
            serverShutdownReconnectRef.current = false;
            forceWebSocketReconnect(url, 0);
          }, retryMs);
          try {
            socket.close();
          } catch {}
          return;
        }

        // 🔹 Actualizar idiomas activos
        if (data.type === "active-broadcasts" && data.active) {
          setActiveLanguages({
            es: !!data.active.es,
            en: !!data.active.en,
            ro: !!data.active.ro,
          });
          console.log("📡 Idiomas activos:", data.active);
        }

        // 🔹 Actualizar número de oyentes
        if (data.type === "listeners-count" && data.listeners) {
          // Reemplazar completamente el estado para reflejar la verdad actual
          setListenerCounts({
            es: data.listeners.es || 0,
            en: data.listeners.en || 0,
            ro: data.listeners.ro || 0,
          });
          setListenerPlatformCounts({
            web: data.listenersByPlatform?.web || 0,
            android: data.listenersByPlatform?.android || 0,
            ios: data.listenersByPlatform?.ios || 0,
            unknown: data.listenersByPlatform?.unknown || 0,
          });
          console.log("👂 Oyentes activos:", {
            byLanguage: data.listeners,
            byPlatform: data.listenersByPlatform,
          });
        }
      } catch (e) {
        console.error("⚠️ Error procesando mensaje WS:", e);
      }
    };

    return socket;
  };

  const scheduleReconnect = (url) => {
    if (reconnectTimeoutRef.current) return;
    const attempt = reconnectAttemptRef.current + 1;
    reconnectAttemptRef.current = attempt;
    const delay = Math.min(30000, Math.pow(2, attempt - 1) * 1000);
    console.log(`🔁 Intento de reconexión #${attempt} en ${delay}ms`);
    reconnectTimeoutRef.current = setTimeout(() => {
      reconnectTimeoutRef.current = null;
      serverShutdownReconnectRef.current = false;
      createWebSocket(url);
    }, delay);
  };

  const startKeepalive = () => {
    stopKeepalive();
    keepaliveIntervalRef.current = setInterval(() => {
      const s = wsRef.current;
      if (s && s.readyState === WebSocket.OPEN) {
        try {
          s.send(JSON.stringify({ type: "ping", ts: Date.now() }));
        } catch (e) {
          console.warn("⚠️ Error enviando ping:", e);
        }
      }
    }, 12000); // Aumentamos a 12s para dar margen al servidor
  };

  const stopKeepalive = () => {
    if (keepaliveIntervalRef.current) {
      clearInterval(keepaliveIntervalRef.current);
      keepaliveIntervalRef.current = null;
    }
  };

  const handleBackgroundTick = () => {
    const s = wsRef.current;
    
    // 1. Si está conectado, mandar ping de mantenimiento
    if (s && s.readyState === WebSocket.OPEN) {
      try {
        s.send(JSON.stringify({ type: "ping", ts: Date.now(), source: 'audio-clock' }));
        console.log("⏱️ Ping enviado desde el reloj de audio");
      } catch (e) {
        console.warn("⚠️ Error enviando ping de audio:", e);
      }
      return;
    }

    // 2. Si NO está abierto y NO estamos ya intentando reconectar, forzar reconexión
    // Esto es CRÍTICO: Usamos timestamps para el bloqueo porque Date.now() no se congela en segundo plano.
    if (!s || s.readyState === WebSocket.CLOSED || s.readyState === WebSocket.CLOSING) {
      const now = Date.now();
      // Solo intentar reconexión si han pasado al menos 10 segundos desde el último intento
      if (now - lastReconnectAttemptRef.current > 10000) {
        console.log("🚨 WebSocket caído en segundo plano. Forzando reconexión inmediata vía Audio Clock...");
        lastReconnectAttemptRef.current = now;
        
        // Limpiar cualquier timeout previo de reconexión para no duplicar
        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
          reconnectTimeoutRef.current = null;
        }

        createWebSocket(signalingUrl);
      }
    }
  };

  useEffect(() => {
    createWebSocket(signalingUrl);
    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      stopKeepalive();
      if (wsRef.current) {
        try {
          wsRef.current.onopen = null;
          wsRef.current.onclose = null;
          wsRef.current.onerror = null;
          wsRef.current.close();
        } catch {}
        wsRef.current = null;
      }
    };
  }, []);

  // ----------------- UI -----------------
  // Solo mostrar pantalla de carga si NO hay socket Y NO estamos reconectando
  // Si estamos reconectando, mantenemos la UI visible
  if (!ws && !reconnecting)
    return (
      <div className="loading-screen" role="status" aria-live="polite">
        <img className="loading-logo" src={logo} alt="" width="72" height="72" />
        <Motif name="cruz" cell={7} />
        <p>Conectando con la transmisión…</p>
      </div>
    );

  const anyLive = activeLanguages.es || activeLanguages.en || activeLanguages.ro;
  const LANGS = [
    { code: "es", word: "Escucha", name: "Español", cta: "Escuchar en español", motif: "rombo" },
    { code: "en", word: "Listen", name: "English", cta: "Listen in English", motif: "cruz" },
    { code: "ro", word: "Ascultă", name: "Română", cta: "Ascultă în română", motif: "zig" },
  ];
  const SCHEDULE = [
    ["Domingos", "10:00–12:00 y 18:00–20:00"],
    ["Martes", "20:00–21:30"],
    ["Jueves", "20:00–21:30"],
  ];

  return (
    <div className="App">
      <header className="topbar">
        <div className="brand">
          <img src={logo} alt="Logotipo de la iglesia EBEN-EZER" width="48" height="48" />
          <div>
            <div className="brand-name">EBEN-EZER</div>
            <div className="brand-sub">Iglesia Pentecostală Rumană · Castellón</div>
          </div>
        </div>
        {reconnecting && (
          <span className="topbar-status" role="status">
            <span className="lamp lamp-warn" aria-hidden="true" />
            Reconectando…
          </span>
        )}
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="kicker">Traducción en vivo</p>
          <h1>Escucha el culto en tu idioma</h1>
          <p className="lead">
            En la iglesia o viendo el directo en YouTube. Pulsa un idioma cuando
            esté en directo.
          </p>
        </div>
        <div className="live-card">
          <p className="live-state">
            <span className={`lamp ${anyLive ? "lamp-live" : "lamp-off"}`} aria-hidden="true" />
            {anyLive ? "En directo ahora" : "Sin emisión ahora"}
          </p>
          <p className="live-title-text">Traducción en vivo</p>
          <p className="live-schedule">Domingos 10:00–12:00 y 18:00–20:00</p>
          <div className="live-meter">
            <StitchMeter ambient active={anyLive} />
          </div>
        </div>
      </section>
      <div className="hem" aria-hidden="true">
        <Motif name="rombo" cell={9} />
      </div>

      {user && (
        <section className="session-bar">
          <p>
            Conectado como <strong>{user.role}</strong>
          </p>
          <button
            className="btn btn-ghost btn-small"
            onClick={() => {
              setUser(null);
              setRole(null);
            }}
          >
            Cerrar sesión
          </button>
        </section>
      )}

      {(nextEvent || role?.role === "broadcaster") && (
        <section className="next-event">
          <Countdown
            targetDate={nextEvent}
            onSetTargetDate={handleSetNextEvent}
            role={role?.role}
          />
        </section>
      )}

      {!role && (
        <section className="lang-bands" aria-label="Elegir idioma">
          {LANGS.map(({ code, word, name, cta, motif }) => {
            const isActive = activeLanguages[code] || activeLanguage === code;
            const count = listenerCounts[code] || 0;
            return (
              <div className={`lang-band lang-${code} ${isActive ? "is-live" : "is-off"}`} key={code}>
                <div className="lang-main">
                  <p className="lang-state">
                    <span className={`lamp ${isActive ? "lamp-live" : "lamp-off"}`} aria-hidden="true" />
                    {name} · {isActive ? "En directo" : "Sin emisión"}
                    {isActive && count > 0 && (
                      <span className={`listener-count ${pop ? "pop" : ""}`}>
                        {" "}· {count} {count === 1 ? "oyente" : "oyentes"}
                      </span>
                    )}
                  </p>
                  <h2 className="lang-word">{word}</h2>
                </div>
                <div className="lang-motif">
                  <Motif name={motif} cell={9} dashed={!isActive} faded={!isActive} />
                </div>
                <button
                  className="btn btn-band"
                  onClick={() => setRole({ role: "listener", language: code })}
                >
                  {isActive ? cta : name}
                </button>
              </div>
            );
          })}
        </section>
      )}

      {shouldShowPlatformCounts && (
        <div className="platform-counts-card" aria-live="polite">
          <span className="platform-counts-title">Oyentes por origen</span>
          <div className="platform-counts-grid">
            <span className="platform-count">
              <Globe size={16} aria-hidden="true" />
              Web: {listenerPlatformCounts.web}
            </span>
            <span className="platform-count">
              <FaAndroid size={16} aria-hidden="true" />
              Android: {listenerPlatformCounts.android}
            </span>
            <span className="platform-count">
              <FaApple size={16} aria-hidden="true" />
              iPhone: {listenerPlatformCounts.ios}
            </span>
          </div>
        </div>
      )}

      {role?.role === "listener" && (
        <section className="listener-container">
          <Listener
            signalingServer={ws}
            language={role.language}
            setRole={setRole}
            onBackgroundTick={handleBackgroundTick}
          />
        </section>
      )}

      {role?.role === "broadcaster" && user?.token && (
        <section className="broadcaster-section">
          <Broadcaster
            signalingServer={ws}
            setRole={setRole}
            token={user.token}
            onLanguageActive={(lang) => {
              setActiveLanguage(lang);
              lastBroadcastLangRef.current = lang;
            }}
            onBroadcastingState={(isBroadcasting) => {
              broadcastingRef.current = isBroadcasting;
            }}
            reconnecting={reconnecting}
          />
        </section>
      )}

      {!user && showAccess && (
        <section className="access-section" id="traductores">
          <Login
            onLogin={(data) => {
              setUser(data);
              if (data.role === "broadcaster") {
                setRole({ role: "broadcaster" });
              }
            }}
          />
        </section>
      )}

      {!role && (
        <section className="app-section">
          <div>
            <h2>Mejor desde la aplicación</h2>
            <p>Para una mejor experiencia, instala y escucha desde la aplicación.</p>
            <div className="app-download-icons">
              <a
                href="https://apps.apple.com/app/traducci%C3%B3n-en-vivo/id6759227856"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-dark"
              >
                <FaApple size={20} aria-hidden="true" />
                App Store
              </a>
              <a
                href="https://play.google.com/store/apps/details?id=com.cds.eben_ezer_live"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-dark"
              >
                <FaAndroid size={20} aria-hidden="true" />
                Play Store
              </a>
            </div>
          </div>
          <div className="app-note">
            <h3>Si usas Android</h3>
            <p>
              En algunos móviles el ahorro de batería congela la app con la
              pantalla apagada y la traducción se corta. Al abrirla, pulsa
              «Ajustar» y elige «No optimizar» o «Sin restricciones».
            </p>
          </div>
        </section>
      )}

      <section className="info-section">
        <div className="info-block">
          <h2>Horario de cultos</h2>
          <dl className="schedule">
            {SCHEDULE.map(([day, hours]) => (
              <div key={day}>
                <dt>{day}</dt>
                <dd>{hours}</dd>
              </div>
            ))}
          </dl>
          <p className="muted">
            Si necesitas auriculares o adaptadores, contacta con el equipo de
            sonido. ¡Gracias por acompañarnos!
          </p>
        </div>
        <div className="info-block">
          <h2>Contacto</h2>
          <ul className="contact-list">
            <li>
              <MapPin aria-hidden="true" />
              <span>Camí de la Donació, 89, 12004, Castellón de la Plana</span>
            </li>
            <li>
              <Phone aria-hidden="true" />
              <a href="tel:+34687210586">+34 687-210-586</a>
            </li>
            <li>
              <Mail aria-hidden="true" />
              <a href="mailto:biserica_ebenezer@yahoo.es">biserica_ebenezer@yahoo.es</a>
            </li>
            <li>
              <MessageCircle aria-hidden="true" />
              <span>WhatsApp: +34 624 227 214</span>
            </li>
            <li>
              <Youtube aria-hidden="true" />
              <a
                href="https://www.youtube.com/@bisericaebenezercastellon"
                target="_blank"
                rel="noopener noreferrer"
              >
                youtube.com/@bisericaebenezercastellon
              </a>
            </li>
            <li>
              <Globe aria-hidden="true" />
              <a
                href="https://www.bisericaebenezer.com"
                target="_blank"
                rel="noopener noreferrer"
              >
                www.bisericaebenezer.com
              </a>
            </li>
          </ul>
          <a
            href="https://wa.me/34637951683?text=Hola!%20Quisiera%20más%20información%20sobre%20la%20transmisión"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
          >
            Solicita un técnico
          </a>
        </div>
      </section>

      <footer className="footer">
        <span>© EBEN-EZER Media 2025</span>
        {!user && (
          <button
            className="footer-link"
            onClick={() => setShowAccess((v) => !v)}
            aria-expanded={showAccess}
          >
            Acceso traductores
          </button>
        )}
      </footer>
    </div>
  );
}

export default App;
