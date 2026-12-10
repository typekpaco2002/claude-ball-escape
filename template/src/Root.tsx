import { Composition, staticFile, delayRender, continueRender } from "remotion";
import { Bounce, SIM_FRAMES } from "./Bounce";

const font = new FontFace("Inter Tight", `url(${staticFile("fonts/InterTight-normal.woff2")})`, { weight: "100 900" });
const fh = delayRender("font");
font.load().then((f) => { document.fonts.add(f); continueRender(fh); });

export const RemotionRoot: React.FC = () => (
  <Composition id="Bounce" component={Bounce} durationInFrames={SIM_FRAMES} fps={60} width={1080} height={1920} />
);
