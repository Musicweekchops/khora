import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const syncPath = path.join(__dirname, "sync_data.json")
const hours = Number(process.argv[2] || 24)
const cutoff = Date.now() - hours * 60 * 60 * 1000

const data = JSON.parse(fs.readFileSync(syncPath, "utf-8"))
const active = Object.values(data.conversaciones || {})
  .filter((c) => (c.lastMessageAt || 0) >= cutoff)
  .sort((a, b) => (b.lastMessageAt || 0) - (a.lastMessageAt || 0))

console.log(`=== AUDITORÍA ÚLTIMAS ${hours}H (${active.length} conversaciones activas) ===\n`)
for (const c of active) {
  const msgs = (c.mensajes || []).filter(
    (m) =>
      (m.timestamp || 0) >= cutoff &&
      m.type !== "notification_template" &&
      m.type !== "automated_greeting_message" &&
      String(m.body || "").trim() !== ""
  )
  if (msgs.length === 0) continue
  console.log(`--- ${c.name || c.phone || c.id} (+${c.phone || "?"}) [${msgs.length} msgs] ---`)
  for (const m of msgs) {
    const hora = new Date(m.timestamp).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" })
    const quien = m.fromMe ? (m.isBot ? "BOT" : "ARNALDO") : "CLIENTE"
    console.log(`  [${hora}] ${quien}: ${String(m.body).replace(/\n/g, " ↵ ").slice(0, 320)}`)
  }
  console.log("")
}
