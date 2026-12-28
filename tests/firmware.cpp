#include "LinkCore.h"
#include <cassert>
#include <iostream>
TestSerial Serial;
static std::string send(const std::string& s){
  Serial.output.clear();Serial.feed(s);while(Serial.available())Link.update();return Serial.output;
}
int main(){
  Link.begin();
  assert(send("L1 1 HELLO\n")=="L1 1 OK UNO_R3 0.1.0 LED\r\n");
  assert(send("L1 2 LED.SET 1\r\n")=="L1 2 OK 1\r\n");
  assert(ledPin==HIGH && Link.ledState());
  assert(send("L1 3 LED.GET\n")=="L1 3 OK 1\r\n");
  assert(send("L1 4 LED.SET 0\n")=="L1 4 OK 0\r\n");
  assert(ledPin==LOW&&!Link.ledState());
  assert(send("L1 5 LED.SET 2\n")=="L1 5 ERR UNKNOWN_OR_BAD_COMMAND\r\n");
  assert(send("L1 6 PING extra extra\n")=="L1 6 ERR BAD_REQUEST\r\n");
  assert(send("L1 0000000000 PING\n").empty());
  assert(send(std::string(80,'A')+"\nL1 7 PING\n")=="L1 7 OK PONG\r\n");
  assert(send("not Link\n").empty());
  Serial.output.clear();Serial.feed("L1 8 PI");Link.update();
  assert(Serial.output.empty());Serial.feed("NG\n");Link.update();
  assert(Serial.output=="L1 8 OK PONG\r\n");
  std::cout<<"Firmware parser and LED abstraction passed.\n";
}
