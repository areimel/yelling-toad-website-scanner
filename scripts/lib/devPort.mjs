import { createServer } from "node:net";

// Can we bind this port on one host? EADDRNOTAVAIL (for example ::1 on a machine without IPv6) counts as free.
function freeOn(port, host) {
  return new Promise((resolve) => {
    const srv = createServer();
    srv.once("error", (e) => resolve(e.code === "EADDRNOTAVAIL" || e.code === "EAFNOSUPPORT"));
    srv.listen(port, host, () => srv.close(() => resolve(true)));
  });
}

// Vite listens on "localhost", which may resolve to 127.0.0.1 or ::1: a holder on either collides.
export async function isFree(port) {
  return (await freeOn(port, "127.0.0.1")) && (await freeOn(port, "::1"));
}

// The first free port in start .. start + tries - 1.
export async function findFreePort(start, tries = 20) {
  for (let port = start; port < start + tries && port <= 65535; port++) {
    if (await isFree(port)) return port;
  }
  throw new Error(`No free port in ${start}-${start + tries - 1}; set APP_DEV_PORT to start elsewhere.`);
}
