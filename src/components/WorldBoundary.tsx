import { Component, type ReactNode } from 'react';
export class WorldBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div role="alert" className="island-error">
        World rendering unavailable. The Command Center and agent roster remain available.{' '}
        <button onClick={() => this.setState({ failed: false })}>Retry World</button>
      </div>
    ) : (
      this.props.children
    );
  }
}
