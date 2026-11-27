import express from "express";
import { createApp } from "./app";
import { getServerConfig } from "./config";

const app = express();
createApp(getServerConfig(), {}, app);

export default app;
