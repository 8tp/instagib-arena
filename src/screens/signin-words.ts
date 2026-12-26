// What the sign-in sheet says about an error, and at which field.
import type { SignInError } from './SignIn';

type Says = [at: 'name' | 'password' | 'again' | 'email' | 'all', words: string];
export const NOT_THE_SAME = 'Not the same';
const SAYS: Record<SignInError | 'differ', Says> = {
  bad_username: ['name', '3 to 20 letters, numbers or _'],
  taken: ['name', 'Taken'],
  reserved: ['name', 'Pick another name'],
  profane: ['name', 'Pick another name'],
  bad_email: ['email', 'Check the address'],
  bad_password: ['password', 'At least 6 characters'],
  differ: ['again', NOT_THE_SAME],
  invalid: ['password', 'Wrong name or password'],
  rate_limited: ['all', 'Too many tries. Wait a minute.'],
  network: ['all', 'No connection'],
};
// The server knows more of them (`auth_busy`), and it can break in ways nobody named (`http_500`).
export const signInSays = (error: string): Says => SAYS[error as keyof typeof SAYS] ?? ['all', 'Try again in a moment'];
