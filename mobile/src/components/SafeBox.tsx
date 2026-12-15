// Запобіжник: якщо шматок екрана впав з помилкою, додаток не закривається, а показує, що сталося.
import { Component, type ReactNode } from 'react';
import { Text, View } from 'react-native';

export class SafeBox extends Component<{ children: ReactNode; name: string }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { err: e instanceof Error ? e.message : String(e) }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: 110, padding: 14, borderRadius: 14, backgroundColor: '#3A0D0D' }}>
        <Text onPress={() => this.setState({ err: null })} style={{ color: '#fff', fontSize: 14 }}>{`${this.props.name}: помилка «${this.state.err}». Тапни, щоб сховати.`}</Text>
      </View>
    );
  }
}
