import { mount } from "svelte";
import "~/assets/main.css";
import App from "../popup/App.svelte";

mount(App, { target: document.getElementById("app")! });
