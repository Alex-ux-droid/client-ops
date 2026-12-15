// Запобіжник: якщо шматок екрана впав з помилкою, додаток не закривається, а показує, що сталося.
import { Component, type ReactNode } from 'react';
import { Text, View } from 'react-native';

export class SafeBox extends Component<{ children: ReactNode; name: string; onReset?: () => void }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { err: e instanceof Error ? e.message : String(e) }; }
  // Де саме впало — перші компоненти зі стеку, щоб наступного разу полагодити одразу.
  componentDidCatch(_e: unknown, info: { componentStack?: string | null }) {
    const where = (info.componentStack ?? '').split('\n').map((l) => l.trim().replace(/^(in|at) /, '').split(' ')[0]).filter(Boolean).slice(0, 4).join(' ← ');
    if (where) this.setState((st) => ({ err: `${st.err} [${where}]` }));
  }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: 110, padding: 14, borderRadius: 14, backgroundColor: '#3A0D0D' }}>
        <Text onPress={() => { this.props.onReset?.(); this.setState({ err: null }); }} style={{ color: '#fff', fontSize: 14 }}>{`${this.props.name}: помилка «${this.state.err}». Тапни, щоб сховати.`}</Text>
      </View>
    );
  }
}
