// Au démarrage du serveur : sauvegarde automatique (vérifiée toutes les heures) et ménage des envois abandonnés.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { runAutoBackupIfDue, cleanTmp } = await import("./lib/backup");

  const tick = async () => {
    try {
      cleanTmp();
      const name = await runAutoBackupIfDue();
      if (name) console.log(`[grippy] sauvegarde automatique : ${name}`);
    } catch (err) {
      console.error("[grippy] sauvegarde automatique en échec :", err);
    }
  };
  setTimeout(tick, 60_000);
  setInterval(tick, 3600_000).unref();
}
