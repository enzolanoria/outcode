export default function WorkbenchLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a className="skip" href="#main">
        Skip to coding workspace
      </a>
      {children}
    </>
  );
}
