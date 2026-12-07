import Link from "next/link";
import { redirect } from "next/navigation";
import { Nav } from "@/components/Nav";
import { FeedbackProvider } from "@/components/Feedback";
import { sessionUser } from "@/lib/http";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // proxy.ts redirige déjà ; cette vérification protège aussi les rendus côté serveur.
  if (!(await sessionUser())) redirect("/login");

  return (
    <FeedbackProvider>
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/" className="brand">
            <span className="brand-name">GRIPPY</span>
            <span className="brand-tag">CDN + MOCK API</span>
          </Link>
          <Nav />
          <a href="/logout" className="logout">
            Déconnexion
          </a>
        </div>
      </header>
      {children}
    </FeedbackProvider>
  );
}
