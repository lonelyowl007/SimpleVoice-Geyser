import assert from "node:assert/strict";
import {Event} from "../../../../web/lib/js/events.js";
import {SvgClient} from "../../../../web/lib/js/client.js";

assert.equal(Event.LEAVE_VC, "leaveVc");
assert.equal(Event.STATUS_CHANGE, "statusChange");
assert.equal(Event.CLIENT_DISCONNECT, "CLIENT_DISCONNECT");
assert.equal(Event.CLIENT_CONNECTING, "CLIENT_CONNECTING");
assert.equal(Event.CLIENT_CONNECTED, "CLIENT_CONNECTED");
assert.equal(Event.CLIENT_DISCONNECTED, "CLIENT_DISCONNECTED");
assert.equal(Event.Client_Connect_Start, "Client_Connect_Start");
assert.equal(Event.Client_Connected, "Client_Connected");
assert.equal(Event.On_VAD_ENERGY_CHANGE, "On_VAD_ENERGY_CHANGE");
assert.equal(Event.LOG, "LOG");

assert.equal(SvgClient.prototype.Event.LEAVE_VC, Event.LEAVE_VC);
assert.equal(typeof SvgClient.Event, "undefined", "Event must not be a SvgClient static");
assert.equal(typeof SvgClient.callEvent, "undefined");

const client = new SvgClient();
assert.equal(client.Event.CLIENT_DISCONNECT, Event.CLIENT_DISCONNECT);
assert.ok(client.voice);
assert.equal(client.voice.PTT, "ptt");
assert.equal(client.voice.VAD, "voice");

let saw = false;
client.registerEvent("notARealEvent", () => {
    saw = true;
});
assert.equal(saw, false, "raw strings must not register as public events");

console.log("client-events.test.mjs ok");
