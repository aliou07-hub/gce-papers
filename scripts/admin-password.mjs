// Le propriétaire choisit lui-même le mot de passe de l'espace administrateur.
// Rien n'est affiché ni gardé dans un fichier ; seule l'empreinte (bcrypt) va en base.
import bcrypt from "bcryptjs";
import { createClient } from "@supabase/supabase-js";

if (!process.stdin.isTTY) {
  console.error("À lancer dans un terminal.");
  process.exit(1);
}
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

/** Reads one line and shows only stars. */
function askHidden(question) {
  return new Promise((resolve) => {
    const { stdin, stdout } = process;
    let value = "";
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    const onData = (chunk) => {
      for (const c of chunk) {
        if (c === "\u0003") process.exit(1); // Ctrl+C
        if (c === "\r" || c === "\n") {
          stdin.off("data", onData);
          stdin.setRawMode(false);
          stdin.pause();
          stdout.write("\n");
          return resolve(value);
        }
        if (c === "\u007f" || c === "\b") {
          if (value) { value = value.slice(0, -1); stdout.write("\b \b"); }
        } else if (c >= " ") { value += c; stdout.write("*"); }
      }
    };
    stdin.on("data", onData);
  });
}

const { data: admins, error } = await db.from("admins").select("id, username");
if (error || admins.length !== 1) {
  console.error(error ? `Lecture impossible : ${error.message}` : `${admins.length} comptes administrateur trouvés, un seul attendu.`);
  process.exit(1);
}
const [admin] = admins;
console.log(`\nCompte administrateur : ${admin.username}`);
console.log("Choisis un nouveau mot de passe : 12 caractères au moins (3 ou 4 mots, c'est très bien).\n");

for (;;) {
  const password = await askHidden("Nouveau mot de passe : ");
  if (password.length < 12) { console.log("Trop court : 12 caractères au moins.\n"); continue; }
  if (Buffer.byteLength(password) > 72) { console.log("Trop long : 72 caractères au plus.\n"); continue; }
  if (password.includes(admin.username)) { console.log("Il ne doit pas contenir ton identifiant.\n"); continue; }
  if ((await askHidden("Encore une fois       : ")) !== password) { console.log("Les deux sont différents. Recommence.\n"); continue; }
  const { data, error: failed } = await db.from("admins").update({ password_hash: await bcrypt.hash(password, 12) }).eq("id", admin.id).select("id");
  if (failed || data.length !== 1) { console.error("Échec, rien n'est changé :", failed?.message ?? ""); process.exit(1); }
  console.log("\nC'est fait. Connecte-toi sur https://www.gcepapers.site/admin/login");
  break;
}
