import { mount } from "svelte";
import "~/assets/main.css";
import App from "./App.svelte";

mount(App, { target: document.getElementById("app")! });
