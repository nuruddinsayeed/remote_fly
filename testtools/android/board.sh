# Runs in the simulated phone, as root: a flight controller on its USB cable.
#   board.sh plug PORTS NAME TCP PRODUCT    its first serial port leads to this
#                                           computer's TCP port, 0 is silence
#   board.sh unplug
G=/config/usb_gadget/fc
case $1 in
plug)
  mkdir -p $G/strings/0x409 $G/configs/c.1/strings/0x409; cd $G
  echo 0x1209 > idVendor; echo $5 > idProduct
  if [ $2 -gt 1 ]; then                      # like ArduPilot with one port, or with two
    echo 0xEF > bDeviceClass; echo 2 > bDeviceSubClass; echo 1 > bDeviceProtocol
  else
    echo 2 > bDeviceClass; echo 2 > bDeviceSubClass; echo 0 > bDeviceProtocol
  fi
  echo ArduPilot > strings/0x409/manufacturer; echo "$3" > strings/0x409/product
  echo 3A003F0018513330 > strings/0x409/serialnumber
  echo main > configs/c.1/strings/0x409/configuration
  for i in $(seq 0 $(($2 - 1))); do mkdir -p functions/acm.usb$i; ln -s functions/acm.usb$i configs/c.1/; done
  echo dummy_udc.0 > UDC
  T=/dev/ttyGS$(cat functions/acm.usb0/port_num)
  # "raw" alone changes letters and more on Android 11
  raw="raw -echo -ignpar -inpck -icrnl -ixon -ixoff -iuclc -ixany -imaxbel -iutf8"
  if [ $4 != 0 ]; then
    setsid sh -c "while [ -e $T ]; do stty -F $T $raw; nc 10.0.2.2 $4 < $T > $T; sleep 0.2; done" > /dev/null 2>&1 &
  fi
  ;;
unplug)
  [ -d $G ] || exit 0
  cd $G; echo "" > UDC
  pkill -f "nc 10.0.2.2"; pkill -f "while . -e /dev/ttyGS"
  rm -f configs/c.1/acm.*; rmdir functions/acm.* 2> /dev/null; true
  ;;
esac
