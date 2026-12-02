// Lets tests load src/data/*, which imports expo-crypto. Import this file first.
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'expo-crypto') return { url: 'node:crypto', shortCircuit: true, format: 'builtin' };
    return next(specifier, context);
  },
});
