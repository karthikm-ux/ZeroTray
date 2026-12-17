export default function Home() {
  return (
    <main className="customer">
      <header className="brand">
        <h1>ZeroTray</h1>
        <p>Print sensitive documents at any shop without leaving a copy behind.</p>
      </header>
      <section className="card">
        <h2>How it works</h2>
        <ol className="steps">
          <li>Scan the QR code on the print shop’s screen with your phone camera.</li>
          <li>Check the code on your phone matches the code on their screen.</li>
          <li>Pick your PDF. It is encrypted on your phone before it leaves.</li>
          <li>Read out your number. The shop prints it, and it is shredded.</li>
        </ol>
        <p className="hint">Shopkeeper? Open the print portal at /print on the shop PC.</p>
      </section>
    </main>
  );
}
