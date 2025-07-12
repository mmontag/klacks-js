import { io } from 'socket.io-client';

class Broker {
  send(data) {}
}

export class LocalBroker extends Broker {
  constructor(channelName) {
    super();
    this.channel = new BroadcastChannel(channelName);
    this.onmessage = null; // The Game class will set this callback

    this.channel.onmessage = (event) => {
      if (this.onmessage) {
        this.onmessage(event.data);
      }
    };
  }

  // Send data to all other connected tabs
  send(data) {
    this.channel.postMessage(data);
  }

  close() {
    this.channel.close();
  }
}

export class NetBroker extends Broker {
  constructor(channelName) {
    super();
    this.channelName = channelName;
    this.onmessage = null; // The Game class will set this callback
    /**
     * The Socket.IO client instance.
     * @type {import("socket.io-client").Socket}
     */
    this.socket = io('http://localhost:3206');
    window.socket = this.socket; // For debugging in browser console

    this.socket.on('connect', () => {
      console.log('Connected to server');
      // this.socket.emit('join', channelName);
    });

    this.socket.on('klacks-message', (data) => {
      if (this.onmessage) {
        this.onmessage(data);
      }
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
