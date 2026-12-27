# Runs in the simulated phone, as root.
#   host.sh radio      the address of an ELRS backpack leads to this computer
#                      (10.0.2.2)
#   host.sh offline    its Wi-Fi leads to the backpack and nowhere else, and the
#                      mobile network everywhere but there
#   host.sh online     and back
#   host.sh usb        make it a phone that takes USB devices, for which Android
#                      has to start again
case $1 in
radio)
  while sh $0 online 2> /dev/null; do :; done     # left over from a test that was stopped
  to="-p udp -d 10.0.0.1 --dport 14555 -j DNAT --to-destination 10.0.2.2:14555"
  iptables -t nat -C OUTPUT $to 2> /dev/null || iptables -t nat -A OUTPUT $to
  ;;
offline|online)
  [ $1 = offline ] && how=-I || how=-D
  iptables $how OUTPUT -o wlan0 ! -d 10.0.2.2 -j DROP
  ip6tables $how OUTPUT -o wlan0 -j DROP
  iptables $how OUTPUT -o eth0 -p udp --dport 14555 -j DROP
  ;;
usb)
  setenforce 0
  pm list features | grep -q usb.host && exit
  P=/data/local/tmp/permissions
  rm -rf $P; mkdir $P; cp /vendor/etc/permissions/*.xml $P/ 2> /dev/null
  echo '<permissions><feature name="android.hardware.usb.host" /></permissions>' > $P/android.hardware.usb.host.xml
  chmod 644 $P/*
  nsenter --mount=/proc/1/ns/mnt -- mount -o bind $P /vendor/etc/permissions
  stop; sleep 1; start
  ;;
esac
