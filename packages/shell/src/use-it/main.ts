import "@fontsource/newsreader/400.css";
import "@fontsource/newsreader/600.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import { mount } from "svelte";
import UseIt from "./UseIt.svelte";

mount(UseIt, { target: document.getElementById("app")! });
