import { ArrowUp } from "lucide-react";
import { brandName, navigation } from "@/config/content";
import { Container, Logo } from "@/components/ui/primitives";

export function Footer() {
  return (
    <footer>
      <Container>
        <div className="foot-row">
          <div>
            <Logo />
            <p>A multiplayer programming arena for friends.</p>
          </div>
          <nav aria-label="Footer">
            {navigation.map((link) => (
              <a key={link.href} href={link.href}>
                {link.label}
              </a>
            ))}
          </nav>
        </div>
        <div className="foot-row">
          <small>
            © {new Date().getFullYear()} {brandName}
          </small>
          <a href="#top" className="inline-flex items-center gap-2">
            Back to top
            <ArrowUp size={16} />
          </a>
        </div>
      </Container>
    </footer>
  );
}
