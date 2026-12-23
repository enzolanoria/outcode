import { Container, Eyebrow } from "@/components/ui/primitives";

export function AccountCard({
  label,
  title,
  description,
  children,
}: {
  label: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <main id="main" className="account-page">
      <Container className="account-card">
        <Eyebrow>{label}</Eyebrow>
        <h1>{title}</h1>
        <p className="account-intro">{description}</p>
        {children}
      </Container>
    </main>
  );
}
