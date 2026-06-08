import Link from 'next/link';
import { PaymentLauncherForm } from '../../../components/payment-launcher-form';

export default function NewPaymentPage() {
  return (
    <main className="page">
      <header className="header">
        <div>
          <h1>Launcher de pagos</h1>
          <p>
            Crea un pago ISO 20022 simulado desde Emisor A hacia Emisor B.
            Este paso valida el inicio operativo del flujo E2E desde la UI.
          </p>
        </div>

        <div className="header-actions">
          <Link className="button button-secondary" href="/">
            Volver al panel
          </Link>
        </div>
      </header>

      <PaymentLauncherForm />
    </main>
  );
}