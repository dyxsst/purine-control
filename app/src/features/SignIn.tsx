import { useState } from 'react';
import { LogIn } from 'lucide-react';
import Ember from '../components/Ember';
import { enterDemo, signInWithGoogle } from '../data/session';
import './signin.css';

export default function SignIn() {
  const [busy, setBusy] = useState(false);
  return (
    <main className="signin">
      <div className="signin__card">
        <Ember mood="curioso" size={168} />
        <h1 className="signin__title">Purine Control</h1>
        <p className="signin__sub">La guarida de Ember: anota lo que comes y tu dragón te avisa antes de pasarte de purinas.</p>
        <button
          className="btn btn--primary btn--big btn--block"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await signInWithGoogle();
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? <span className="spinner" /> : <LogIn />}
          Entrar con Google
        </button>
        <button className="btn btn--quiet btn--block" onClick={enterDemo}>
          Probar sin cuenta
        </button>
        <p className="signin__fine">Sin cuenta, los datos se quedan solo en este dispositivo. Con tu cuenta se sincronizan en todos tus equipos y solo tú puedes verlos.</p>
      </div>
    </main>
  );
}
