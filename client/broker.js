import { io } from 'socket.io-client';

class Broker {
  send(data) {}
}

export class NetBroker extends Broker {
  constructor(channelName) {
    super();
    this.channelName = channelName;
    /**
     * The Socket.IO client instance.
     * @type {import("socket.io-client").Socket}
     */
    this.socket = io('http://localhost:3206');
    window.socket = this.socket; // For debugging in browser console

    this.socket.on('connect', () => {
      console.log('Connected to server');
    });
  }

  // It now accepts an optional 'ack' (acknowledgement) callback function.
  send(eventName, data, ack = null) {
    this.socket.emit(eventName, data, ack);
  }

  close() {
    this.socket.disconnect();
  }
}
