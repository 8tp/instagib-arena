// Under everything. Without it React takes the whole page away when one part of it breaks, and
// what is left is black. Mostly that part went with a release: then the new page loads by itself.
import { Component, type ReactNode } from 'react';
import { renew } from '../use-new-build';
import { Splash } from './Splash';

const AGAIN_MS = 3_000; // the server may be on its way up
const TRIES = 10;

export class Broken extends Component<{ children: ReactNode }, { broken: boolean; stays: boolean }> {
  state = { broken: false, stays: false };
  private timer = 0;

  static getDerivedStateFromError() {
    return { broken: true };
  }
  componentDidCatch() {
    document.exitPointerLock?.();
    const ask = async (n: number): Promise<void> => {
      if (await renew()) return;
      this.setState({ stays: true });
      if (n < TRIES) this.timer = window.setTimeout(() => void ask(n + 1), AGAIN_MS);
    };
    void ask(1);
  }
  componentWillUnmount() {
    window.clearTimeout(this.timer);
  }
  render() {
    if (!this.state.broken) return this.props.children;
    if (!this.state.stays) return <Splash />;
    return (
      <Splash>
        <div className='q-broken' role='alert'>
          <p>Something broke</p>
          <button type='button' className='k-slab k-yellow' onClick={() => window.location.reload()}><span className='k-name'>Reload</span></button>
        </div>
      </Splash>
    );
  }
}
