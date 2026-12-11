// Typefaces used by the stage themes. Each one is exposed as a CSS variable that stage.css
// maps to a theme's display, body and mono fonts. Nothing is preloaded: a browser only
// downloads the files of the theme it is showing. next/font needs each loader in its own module-level const.
import {
  Archivo, Archivo_Black, Audiowide, Baloo_2, Barlow, Bebas_Neue, Big_Shoulders, Bungee, Caveat, Crimson_Pro,
  DM_Sans, DM_Serif_Display, Fredoka, IBM_Plex_Mono, IBM_Plex_Sans, Inter_Tight, JetBrains_Mono, Libre_Franklin,
  Manrope, Mona_Sans, Outfit, Patrick_Hand, Playfair_Display, Sora, Unbounded,
} from "next/font/google";

const mona = Mona_Sans({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-mona", axes: ["wdth"] });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-jetbrains" });
const crimson = Crimson_Pro({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-crimson" });
const interTight = Inter_Tight({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-inter-tight" });
const archivoBlack = Archivo_Black({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-archivo-black", weight: "400" });
const archivo = Archivo({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-archivo" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-plex-mono", weight: ["400", "600"] });
const plexSans = IBM_Plex_Sans({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-plex-sans" });
const audiowide = Audiowide({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-audiowide", weight: "400" });
const sora = Sora({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-sora" });
const caveat = Caveat({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-caveat" });
const patrick = Patrick_Hand({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-patrick", weight: "400" });
const fredoka = Fredoka({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-fredoka" });
const bungee = Bungee({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-bungee", weight: "400" });
const outfit = Outfit({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-outfit" });
const bigShoulders = Big_Shoulders({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-big-shoulders", axes: ["opsz"] });
const barlow = Barlow({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-barlow", weight: ["400", "500", "600"] });
const bebas = Bebas_Neue({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-bebas", weight: "400" });
const playfair = Playfair_Display({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-playfair" });
const franklin = Libre_Franklin({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-franklin" });
const baloo = Baloo_2({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-baloo" });
const dmSerif = DM_Serif_Display({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-dm-serif", weight: "400" });
const dmSans = DM_Sans({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-dm-sans" });
const unbounded = Unbounded({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-unbounded" });
const manrope = Manrope({ subsets: ["latin"], preload: false, display: "swap", variable: "--f-manrope" });

const fonts = [mona, jetbrains, crimson, interTight, archivoBlack, archivo, plexMono, plexSans, audiowide, sora, caveat, patrick, fredoka, bungee, outfit, bigShoulders, barlow, bebas, playfair, franklin, baloo, dmSerif, dmSans, unbounded, manrope];

/** Class names that define every stage font variable. Put on the stage root. */
export const stageFontVars = fonts.map((f) => f.variable).join(" ");
