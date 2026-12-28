package com.remotefly.missioncontrol;

/** A connection to the drone: the USB cable, a Bluetooth module or the radio. */
interface Wire {
    /** Returns at once. What cannot be sent is lost, as it would be on the air. */
    void write(byte[] data);

    void close();

    /** Where goes what the drone says. */
    interface Listener {
        /** The array is used again afterwards. */
        void onBytes(byte[] data, int length);

        /** The radio only: whom it listens to from now on. */
        void onRadio(String address);

        /** It ended by itself, as when the cable is pulled out. */
        void onEnd();
    }
}
