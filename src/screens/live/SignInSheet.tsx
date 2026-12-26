// Sign in, register, or (where it is offered) go on as a guest, on the real server.
import type { AuthApi } from '../../auth';
import { SignIn, type SignInError } from '../SignIn';
import { forgotApi, showSaved } from './passwords';

export default function SignInSheet({ auth, register, guest, onIn, onClose }: {
  auth: AuthApi;
  register?: boolean;
  guest?: boolean; // somebody who only wants to open a case
  onIn: () => void; // they are somebody now
  onClose: () => void;
}) {
  return (
    <SignIn register={register ?? !!auth.guest} name={auth.guest?.name ?? ''} forgot={forgotApi} onClose={onClose}
      onGuest={guest ? () => { void auth.startGuest().then((bad) => (bad ? undefined : onIn())); } : undefined}
      onSubmit={async (what, f) => {
        const bad = await (what === 'register' ? auth.register(f.name, f.password, f.email) : auth.login(f.name, f.password));
        if (!bad && what === 'register' && f.email) showSaved(f.email);
        if (!bad) onIn();
        return bad as SignInError | null;
      }} />
  );
}
