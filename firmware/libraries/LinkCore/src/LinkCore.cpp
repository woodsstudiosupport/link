#include "LinkCore.h"
#include <string.h>
LinkCore Link;

void LinkCore::begin(unsigned long baud) {
  Serial.begin(baud);
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, LOW);
  led_ = false; used_ = 0; discard_ = false;
}
void LinkCore::reply(const char* id, const __FlashStringHelper* result, const __FlashStringHelper* value) {
  Serial.print(F("L1 ")); Serial.print(id); Serial.print(' ');
  Serial.print(result); Serial.print(' '); Serial.println(value);
}
void LinkCore::dispatch(char* line) {
  char* ctx = nullptr;
  char* version = strtok_r(line, " ", &ctx);
  char* id = strtok_r(nullptr, " ", &ctx);
  char* cmd = strtok_r(nullptr, " ", &ctx);
  char* arg = strtok_r(nullptr, " ", &ctx);
  char* extra = strtok_r(nullptr, " ", &ctx);
  if (!version || strcmp(version,"L1") || !id) return;
  size_t len = strlen(id);
  if (!len || len > 9) return;
  for (size_t i=0;i<len;i++) if (id[i]<'0'||id[i]>'9') return;
  if (!cmd || extra) { reply(id,F("ERR"),F("BAD_REQUEST")); return; }
  if (!strcmp(cmd,"HELLO") && !arg) reply(id,F("OK"),F("UNO_R3 0.1.0 LED"));
  else if (!strcmp(cmd,"PING") && !arg) reply(id,F("OK"),F("PONG"));
  else if (!strcmp(cmd,"LED.GET") && !arg) reply(id,F("OK"),led_?F("1"):F("0"));
  else if (!strcmp(cmd,"LED.SET") && arg && (!strcmp(arg,"0") || !strcmp(arg,"1"))) {
    led_ = arg[0]=='1';
    digitalWrite(LED_BUILTIN,led_?HIGH:LOW);
    reply(id,F("OK"),led_?F("1"):F("0"));
  } else reply(id,F("ERR"),F("UNKNOWN_OR_BAD_COMMAND"));
}
void LinkCore::update() {
  // Bound work per loop so native applications can continue doing other tasks.
  for (uint8_t work=0;work<64 && Serial.available();work++) {
    char c = (char)Serial.read();
    if (c=='\n') {
      if (!discard_ && used_) { line_[used_]='\0'; dispatch(line_); }
      used_=0; discard_=false;
    } else if (c=='\r') { continue; }
    else if (!discard_) {
      if (used_ >= sizeof(line_)-1 || c<32 || c>126) { discard_=true; used_=0; }
      else line_[used_++]=c;
    }
  }
}
