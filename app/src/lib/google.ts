/** Public by design: Google puts this id in every sign-in page. The client secret is never used. */
export const googleWebClientId =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
  '823040372763-drqa6pnp99g94647ghle5o3is4m89s50.apps.googleusercontent.com';
