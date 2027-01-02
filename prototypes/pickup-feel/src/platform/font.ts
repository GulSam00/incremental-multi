import fontUrl from '../assets/galmuri14-ks.woff2?inline';

/** 도트 글꼴. 읽지 못하면 기본 글꼴로 계속한다. 바이트로 넘겨, 글꼴 주소를 막는 환경에서도 열린다. */
export async function loadFont(): Promise<void> {
  try {
    const base64 = fontUrl.slice(fontUrl.indexOf(',') + 1);
    const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
    document.fonts.add(await new FontFace('Galmuri14', bytes.buffer).load());
  } catch (error: unknown) {
    console.warn('도트 글꼴을 읽지 못해 기본 글꼴을 씁니다.', error);
  }
}
