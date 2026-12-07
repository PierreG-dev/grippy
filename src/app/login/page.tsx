import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { sessionUser } from "@/lib/http";
import { StarField } from "@/components/StarField";
import { PasswordField } from "./PasswordField";

export const metadata: Metadata = { title: "Connexion" };

const ERRORS: Record<string, string> = {
  identifiants: "Identifiants incorrects.",
  essais: "Trop d'essais. Réessayez dans quelques minutes.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await sessionUser()) redirect("/");
  const { erreur } = await searchParams;
  const error = typeof erreur === "string" ? (ERRORS[erreur] ?? ERRORS.identifiants) : null;

  return (
    <div className="login-page">
      <main className="login-main">
        <StarField />
        {/* Formulaire HTML classique : mêmes champs et même adresse que l'ancienne version. */}
        <form method="post" action="/login" className="login-card">
          <h1 className="login-brand" style={{ margin: 0, fontWeight: 400 }}>
            <span className="n">GRIPPY</span>
            <span className="t">CDN · ADMIN</span>
          </h1>

          {error && (
            <p role="alert" className="alert">
              {error}
            </p>
          )}

          <label className="field">
            Nom d&apos;utilisateur
            <input name="username" autoComplete="username" required className="input" style={{ padding: 12, fontSize: 15 }} />
          </label>
          <PasswordField />
          <label className="check">
            <input type="checkbox" name="remember" /> Rester connecté 30 jours
          </label>
          <button type="submit" className="btn btn-primary" style={{ fontSize: 15, padding: 14 }}>
            Se connecter
          </button>
          <p className="hint" style={{ textAlign: "center", fontSize: 12 }}>
            Espace réservé au formateur. Les fichiers et les routes publiques restent accessibles sans connexion.
          </p>
        </form>
      </main>
    </div>
  );
}
