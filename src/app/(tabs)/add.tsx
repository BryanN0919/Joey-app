import { Redirect } from 'expo-router';

// Placeholder route behind the center [+] button. The button opens /quick-add instead,
// so this screen is only reached by deep link; send it home.
export default function AddTab() {
  return <Redirect href="/" />;
}
